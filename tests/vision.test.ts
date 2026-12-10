import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeVehicle, detectSpots, resetGeminiState, visionProvider } from "../server/vision.mjs";

/** Réponse de l'Interactions API telle que documentée : le JSON produit est un texte dans steps[].content[]. */
const interaction = (json: unknown, status = "completed") => ({
  id: "v1_test",
  object: "interaction",
  model: "gemini-4-hydrogen",
  status,
  steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(json) }] }],
});
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("reconnaissance visuelle par Gemini", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.stubEnv("GEMINI_API_KEY", "cle-de-test");
    vi.stubEnv("VISION", "");
    resetGeminiState();
    vi.stubEnv("GEMINI_MODEL", undefined);
    vi.stubEnv("GEMINI_FALLBACK_MODELS", undefined);
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("choisit Gemini dès que la clé est définie, sauf avec VISION=off", () => {
    expect(visionProvider()).toBe("gemini");
    vi.stubEnv("VISION", "off");
    expect(visionProvider()).toBeNull();
  });

  it("décrit un véhicule : requête conforme, réponse au format de l'interface", async () => {
    fetchMock.mockResolvedValueOnce(reply(interaction({ vehicule_present: true, categorie: "Citadine", couleur: "Rouge", modele_approx: "Clio / 208", confiance: 1.4 })));
    const r = await describeVehicle("QUJD");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ vehicule_present: true, categorie: "Citadine", couleur: "Rouge", modele_approx: "Clio / 208", confiance: 1, modele_ia: "gemini-4-hydrogen" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect(init.headers["x-goog-api-key"]).toBe("cle-de-test");
    const sent = JSON.parse(init.body);
    expect(sent.store).toBe(false);
    expect(sent.input[0]).toEqual({ type: "image", data: "QUJD", mime_type: "image/jpeg" });
    expect(sent.response_format.schema.properties.couleur.enum).toContain("Gris / Argent");
  });

  it("lit aussi le format de réponse de la première version de l'API (outputs)", async () => {
    const vehicle = { vehicule_present: true, categorie: "SUV / 4x4", couleur: "Noir", modele_approx: "inconnu", confiance: 0.6 };
    fetchMock.mockResolvedValueOnce(reply({ model: "gemini-4-hydrogen", status: "completed", outputs: [{ type: "text", text: JSON.stringify(vehicle) }] }));
    expect(await describeVehicle("QUJD")).toMatchObject({ status: 200, body: { categorie: "SUV / 4x4", couleur: "Noir" } });
  });

  it("convertit les places repérées (0 à 1000) en pixels, longueur et azimut", async () => {
    fetchMock.mockResolvedValueOnce(
      reply(
        interaction({
          places: [
            { x1: 100, y1: 200, x2: 150, y2: 200, implantation: "creneau", confiance: 0.9 },
            { x1: 500, y1: 100, x2: 500, y2: 300, implantation: "bataille", confiance: 0.7 },
          ],
          masques: [{ x1: 0, y1: 500, x2: 1000, y2: 500, nature: "canopee" }],
        }),
      ),
    );
    const r = await detectSpots("QUJD", { width: 1000, height: 500, mpp: 0.2 });
    expect(r.status).toBe(200);
    const body = r.body as { places: Record<string, unknown>[]; masques: Record<string, unknown>[] };
    expect(body.places[0]).toMatchObject({ x: 125, y: 100, longueur_px: 50, largeur_px: 11, azimut_deg: 90, implantation: "creneau" });
    expect(body.places[1]).toMatchObject({ x: 500, y: 100, longueur_px: 100, largeur_px: 12.5, azimut_deg: 0, implantation: "bataille" });
    expect(body.masques[0]).toMatchObject({ x1: 0, y1: 250, x2: 1000, y2: 250, nature: "canopee" });
  });

  it("envoie des schémas sans bornes, que les modèles légers acceptent", async () => {
    // avec maxItems et des nombres bornés, gemini-flash-lite-latest refusait la détection des places :
    // « The specified schema produces a constraint that has too many states for serving » (relevé le 2026-12-10)
    fetchMock.mockResolvedValueOnce(reply(interaction({ places: [], masques: [] })));
    await detectSpots("QUJD", { width: 800, height: 600, mpp: 0.2 });
    fetchMock.mockResolvedValueOnce(reply(interaction({ vehicule_present: false, categorie: "Citadine", couleur: "Noir", modele_approx: "inconnu", confiance: 0.1 })));
    await describeVehicle("QUJD");
    for (const [, init] of fetchMock.mock.calls) {
      expect(JSON.stringify(JSON.parse(init.body).response_format.schema)).not.toMatch(/maxItems|minItems|minimum|maximum/);
    }
  });

  it("écarte les places hors de l'image et borne la confiance, puisque le schéma ne le fait plus", async () => {
    fetchMock.mockResolvedValueOnce(
      reply(
        interaction({
          places: [
            { x1: 100, y1: 200, x2: 150, y2: 200, implantation: "creneau", confiance: 7 },
            { x1: 1200, y1: 200, x2: 1300, y2: 200, implantation: "creneau", confiance: 0.9 },
          ],
          masques: [{ x1: 0, y1: 500, x2: 1500, y2: 500, nature: "ombre" }],
        }),
      ),
    );
    const body = (await detectSpots("QUJD", { width: 1000, height: 500, mpp: 0.2 })).body as { places: { confiance: number }[]; masques: unknown[] };
    expect(body.places).toHaveLength(1);
    expect(body.places[0].confiance).toBe(1);
    expect(body.masques).toHaveLength(0);
  });

  it("traduit les erreurs du service en messages pour l'interface", async () => {
    fetchMock.mockResolvedValueOnce(reply({ error: { code: "authentication", message: "bad key" } }, 401));
    expect(await describeVehicle("QUJD")).toMatchObject({ status: 503, body: { error: expect.stringContaining("GEMINI_API_KEY") } });
    // format réellement renvoyé par la passerelle Google pour une clé invalide (relevé le 2026-12-09)
    fetchMock.mockResolvedValueOnce(
      reply([{ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }], 400),
    );
    expect(await describeVehicle("QUJD")).toMatchObject({ status: 503, body: { error: expect.stringContaining("GEMINI_API_KEY") } });
    // quota atteint sur le modèle configuré puis sur les deux modèles de secours par défaut
    for (let i = 0; i < 3; i++) fetchMock.mockResolvedValueOnce(reply({ error: { code: "rate_limit_exceeded", message: "slow down" } }, 429));
    expect((await describeVehicle("QUJD")).status).toBe(429);
    fetchMock.mockResolvedValueOnce(reply(interaction({ places: [] }, "incomplete")));
    expect(await detectSpots("QUJD", { width: 800, height: 600, mpp: 0.2 })).toMatchObject({ status: 502, body: { error: expect.stringContaining("tronquée") } });
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await describeVehicle("QUJD")).status).toBe(503);
  });

  // réponse réellement renvoyée par Google le 2026-12-10, modèle saturé
  const saturated = () => reply({ error: { message: "gemini-4-hydrogen is currently experiencing high demand, spikes in demand are usually temporary. Please try again later.", code: "service_unavailable" } }, 503);

  it("passe au modèle de secours quand le modèle configuré est saturé", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce(saturated());
    fetchMock.mockResolvedValueOnce(reply({ ...interaction({ vehicule_present: true, categorie: "Utilitaire / Fourgon", couleur: "Blanc", modele_approx: "Kangoo", confiance: 0.8 }), model: "gemini-flash-lite-latest" }));
    const r = await describeVehicle("QUJD");
    expect(r).toMatchObject({ status: 200, body: { categorie: "Utilitaire / Fourgon", modele_ia: "gemini-flash-lite-latest" } });
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).model)).toEqual(["gemini-4-hydrogen", "gemini-flash-lite-latest"]);
  });

  const models = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).model);
  /** Lance un appel en sautant les pauses entre deux essais. */
  const withoutPauses = async <T,>(call: () => Promise<T>) => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const pending = call();
    await vi.runAllTimersAsync();
    return pending;
  };

  it("essaie les modèles à tour de rôle, 5 fois au plus, et dit clairement que Gemini est saturé", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("GEMINI_FALLBACK_MODELS", "modele-a, modele-b");
    fetchMock.mockImplementation(async () => saturated());
    const r = await withoutPauses(() => describeVehicle("QUJD"));
    expect(r).toMatchObject({ status: 503, body: { error: "Gemini est saturé chez Google (modèles essayés : gemini-4-hydrogen, modele-a, modele-b), réessayez dans une minute." } });
    expect(models()).toEqual(["gemini-4-hydrogen", "modele-a", "modele-b", "gemini-4-hydrogen", "modele-a"]);
  });

  it("réessaie après une pause : un 503 isolé ne fait pas échouer la photo", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("GEMINI_FALLBACK_MODELS", "");
    fetchMock.mockResolvedValueOnce(saturated()).mockResolvedValueOnce(saturated());
    fetchMock.mockResolvedValueOnce(reply(interaction({ vehicule_present: true, categorie: "Citadine", couleur: "Bleu", modele_approx: "inconnu", confiance: 0.7 })));
    expect(await withoutPauses(() => describeVehicle("QUJD"))).toMatchObject({ status: 200, body: { couleur: "Bleu" } });
    expect(models()).toEqual(["gemini-4-hydrogen", "gemini-4-hydrogen", "gemini-4-hydrogen"]);
  });

  it("fait passer un modèle saturé deux fois de suite après les autres pendant une minute", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const ok = () => reply(interaction({ vehicule_present: false, categorie: "Citadine", couleur: "Noir", modele_approx: "inconnu", confiance: 0.1 }));
    fetchMock.mockResolvedValueOnce(saturated()).mockResolvedValueOnce(ok()); // 1er 503 : gardé en tête
    fetchMock.mockResolvedValueOnce(saturated()).mockResolvedValueOnce(ok()); // 2e 503 d'affilée : mis de côté
    fetchMock.mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok());
    for (let i = 0; i < 3; i++) await describeVehicle("QUJD");
    expect(models()).toEqual(["gemini-4-hydrogen", "gemini-flash-lite-latest", "gemini-4-hydrogen", "gemini-flash-lite-latest", "gemini-flash-lite-latest"]);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
    await describeVehicle("QUJD");
    expect(models().at(-1)).toBe("gemini-4-hydrogen");
  });

  it("garde en tête un modèle rapide après un 503 isolé", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("GEMINI_MODEL", "gemini-flash-lite-latest");
    vi.stubEnv("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash");
    const ok = () => reply(interaction({ vehicule_present: false, categorie: "Citadine", couleur: "Noir", modele_approx: "inconnu", confiance: 0.1 }));
    fetchMock.mockResolvedValueOnce(saturated()).mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok());
    await describeVehicle("QUJD");
    await describeVehicle("QUJD");
    expect(models()).toEqual(["gemini-flash-lite-latest", "gemini-3.5-flash", "gemini-flash-lite-latest"]);
  });

  it("par défaut, essaie gemini-flash-lite-latest puis gemini-3.5-flash, avec des pauses croissantes", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockImplementation(async () => saturated());
    const pauses: number[] = [];
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => {
      pauses.push(ms ?? 0);
      return realSetTimeout(fn, 0);
    }) as typeof setTimeout);
    const r = await detectSpots("QUJD", { width: 800, height: 600, mpp: 0.2 });
    expect(r.status).toBe(503);
    expect(models()).toEqual([
      "gemini-4-hydrogen", "gemini-flash-lite-latest", "gemini-3.5-flash",
      "gemini-4-hydrogen", "gemini-flash-lite-latest", "gemini-3.5-flash",
      "gemini-4-hydrogen", "gemini-flash-lite-latest",
    ]);
    expect(pauses).toEqual([800, 800, 800, 1600, 1600]);
  });

  it("ne revient pas sur un modèle retiré ou sans quota, ni sur aucun pour une clé refusée", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("GEMINI_FALLBACK_MODELS", "gemini-flash-lite-latest");
    fetchMock.mockResolvedValueOnce(reply({ error: { code: "not_found", message: "no longer available" } }, 404));
    fetchMock.mockResolvedValueOnce(reply({ error: { code: "rate_limit_exceeded", message: "limit: 0" } }, 429));
    expect(await describeVehicle("QUJD")).toMatchObject({ status: 503, body: { error: expect.stringContaining("introuvable") } });
    expect(models()).toEqual(["gemini-4-hydrogen", "gemini-flash-lite-latest"]);
    fetchMock.mockResolvedValueOnce(reply({ error: { code: "authentication", message: "bad key" } }, 401));
    expect(await describeVehicle("QUJD")).toMatchObject({ status: 503, body: { error: expect.stringContaining("GEMINI_API_KEY") } });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
