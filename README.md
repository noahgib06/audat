# Atelier Stationnement

Plateforme d'enquête **occupation–rotation du stationnement** selon la méthode CERTU : inventaire géoréférencé des places, préparation des circuits, relevé sur téléphone hors ligne, grille de rotation, durées, ratios, diagnostics et restitution.

Projet réalisé pendant un hackathon. Les données de démonstration sont **simulées** et les plaques sont **fictives**.

## Démarrage

Prérequis : Node.js 22.13 ou plus récent.

```bash
npm install
npm run dev          # API sur :8787 et interface Vite sur http://localhost:5173
```

Version complète, avec mode hors ligne et HTTPS pour les téléphones :

```bash
npm run build        # vérification des types, interface (dist/) et bibliothèque de calcul du serveur (server/gen/)
npm start            # http://localhost:8787 et https://<adresse-du-poste>:8443
```

Au démarrage, le serveur affiche les adresses à ouvrir depuis un téléphone connecté au même Wi-Fi. Le certificat est auto-signé : acceptez-le une fois sur chaque téléphone. Le HTTPS est obligatoire pour le GPS et l'appareil photo.

## Scénario de démonstration (jury)

1. Sur l'accueil, cliquez **★ Charger le scénario Démo Jury** : 20 places, 2 circuits, 2 passages déjà relevés.
2. Dans **Démo jury**, scannez le QR code d'un circuit avec un téléphone et jouez le 3e passage en direct : même occupation mais véhicules changés, plus un véhicule hors case.
3. La **supervision** montre les observations du téléphone sur la carte, en temps réel.
4. **Exports et rapport** : CSV normalisé, puis grille reconstruite à partir de ce CSV. Le comparatif papier / téléphone est sur la page de démo.

Autres scénarios : **Journée type 06 h–20 h** (graphique des durées, ratios), et **Avant / après une réforme** : un relevé T0 daté 52 semaines plus tôt et un relevé T1 après passage de deux rues en payant rotatif. Ce scénario alimente aussi le diagnostic « avant / après » et l'observatoire pluriannuel (Administration).

## Parcours dans l'application

| Étape | Écrans |
| --- | --- |
| Préparer | Campagne (périmètre, calendrier des passages, mode d'identification, fiche signalétique), inventaire des places (dessin, import SIG, détection sur orthophoto), tronçons et circuits (QR codes) |
| Relever | Application terrain (`#/terrain/...`, hors ligne, saisie au pouce, dictée des fragments de plaque), supervision |
| Analyser | Grille de rotation, durées et ratios, carte d'occupation, diagnostics (profils, ventouses, comparateur, simulateur, avant / après), autres enquêtes CERTU (hors voirie, parcs, temps de recherche, cordon, horodateurs) |
| Restituer | Paquet d'export (CSV, GeoJSON WGS84 et Lambert-93, contrôle de jointure QGIS, fiche RGPD), rapport A4 imprimable, API |
| Administrer | Comptes et rôles, organisations, vue consolidée multi-communes, observatoire pluriannuel |

## Comptes et rôles

Par défaut, le serveur tourne en **mode atelier** : pas d'authentification, le rôle se choisit en haut de page pour la démonstration. Pour exiger des comptes :

```bash
AUTH=on ADMIN_PIN=123456 npm start
```

Au premier démarrage, un compte `admin` est créé avec ce code PIN, ou avec un code aléatoire affiché dans la console si `ADMIN_PIN` est absent. Les autres comptes se créent dans **Administration**. Les rôles disponibles sont : administrateur, chargé d'études, géomaticien, enquêteur, élu (lecture seule).

Le serveur contrôle chaque lecture et chaque écriture, enregistrement par enregistrement : organisation de la campagne, campagne et circuit du QR code, table et rôle. L'interface applique les mêmes règles. Les enquêteurs n'ont pas besoin de compte : le QR code d'un circuit donne un jeton limité à ce circuit, valable 3 jours.

## Reconnaissance visuelle (optionnelle)

Deux fonctions font appel à un modèle d'IA côté serveur, Gemini (Google) ou Claude (Anthropic) :

- la description d'un véhicule (catégorie, couleur, modèle approché) à partir d'une vignette réduite et floutée par le téléphone ;
- la détection de places sur l'orthophoto IGN dans l'inventaire.

Les images ne sont jamais écrites sur disque ni journalisées. Le serveur ne renvoie que du JSON. Sans service configuré, l'application fonctionne normalement et ces boutons sont désactivés. La carte « Serveur de synchronisation » de l'accueil indique le service actif.

### Avec Gemini (Google AI Studio)

Créez une clé d'API sur [Google AI Studio](https://aistudio.google.com/), puis :

```bash
GEMINI_API_KEY=<votre clé> npm start
```

Le modèle par défaut est `gemini-4-hydrogen` ; `GEMINI_MODEL` en choisit un autre. Quand ce modèle est saturé chez Google (erreur 503 « high demand », fréquente sur l'offre gratuite), à court de quota (20 requêtes par jour pour `gemini-4-hydrogen` en offre gratuite), retiré ou trop lent, le serveur essaie à tour de rôle les modèles de secours de `GEMINI_FALLBACK_MODELS` : par défaut `gemini-flash-lite-latest` (environ 1 s par photo, saturé par moments), puis `gemini-3.5-flash` (10 à 30 s, mais plus disponible). Il réessaie après une pause qui s'allonge (0,8 s, 1,6 s, 3,2 s, 5 s au plus), dans la limite de 5 appels pour une photo (20 s) et de 8 pour une détection de places (120 s). Un modèle saturé deux fois de suite passe après les autres pendant une minute, un modèle sans quota pendant dix minutes. Chaque échec est noté dans le journal du serveur, et le modèle qui a répondu est renvoyé dans `modele_ia`. Les appels passent par l'Interactions API (`/v1beta/interactions`), avec `store: false` pour que Google ne conserve pas les échanges.

L'offre gratuite convient aux essais. Les conditions de l'API Gemini imposent en revanche l'offre payante (facturation activée sur le projet Google) pour un outil mis à disposition d'utilisateurs de l'Espace économique européen, de Suisse ou du Royaume-Uni : c'est le cas d'un déploiement chez un client en France.

### Avec Claude (Anthropic)

Connectez-vous à la Claude Console avec l'outil en ligne de commande d'Anthropic, puis démarrez :

```bash
ant auth login
VISION=on npm start
```

Attention : sous Linux, `dnf install ant` ou `apt install ant` installent Apache Ant, un outil Java sans rapport. L'outil d'Anthropic se télécharge sur [github.com/anthropics/anthropic-cli](https://github.com/anthropics/anthropic-cli/releases).

Vous pouvez aussi définir la variable `ANTHROPIC_API_KEY` : la fonction s'active alors sans `VISION=on`. Les appels utilisent le modèle `claude-opus-5-5` et le repli côté serveur (`server-side-fallback-2026-07-01`) : si le modèle est indisponible, l'API bascule sur un modèle de secours.

Si une clé Gemini et des identifiants Anthropic sont tous deux présents, Gemini est utilisé.

## Hors ligne

L'application s'installe comme une application web (PWA). Le service worker garde en cache l'application construite et les tuiles cartographiques déjà vues. Le fond de carte se précharge depuis la supervision, ou depuis l'écran d'accueil du circuit sur le téléphone. Les relevés sont écrits dans IndexedDB, puis envoyés dès que le réseau revient. Le serveur arbitre les conflits : la modification la plus récente l'emporte, et chaque changement est journalisé.

## API

Documentation OpenAPI : `/api/docs`. Principales routes en lecture :

- `/api/v1/campaigns/{id}` : campagne ;
- `/api/v1/campaigns/{id}/spots?crs=2154` : places ;
- `/api/v1/campaigns/{id}/observations?format=csv&anonymise=1` : observations ;
- `/api/v1/campaigns/{id}/troncons?format=csv` : indicateurs par tronçon ;
- `/api/v1/campaigns/{id}/ratios` et `/api/v1/campaigns/{id}/grid` : ratios et grille ;
- `/api/v1/campaigns/{id}/audit` : journal des modifications.

## RGPD

- Aucune plaque complète n'est conservée. Les modes d'identification sont : visuel seul, fragment tronqué (règle au choix) ou mixte. Une plaque complète saisie par erreur est tronquée avant enregistrement.
- Aucune image n'est stockée. Si la reconnaissance visuelle est activée, une vignette réduite et pixellisée sur la plaque est envoyée au service choisi (Google ou Anthropic), sans être conservée par le serveur.
- Les élus reçoivent des observations sans fragment de plaque.
- L'export open data est anonymisé : coordonnées arrondies, sans identifiant d'appareil ni de personne.
- La fiche de conformité est générée avec chaque export. Elle indique la durée de conservation, le contact et l'empreinte SHA-256 du jeu de données.

## Variables d'environnement

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `PORT` | `8787` | Port HTTP |
| `HTTPS_PORT` | `8443` | Port HTTPS (certificat auto-signé dans `data/tls/`) |
| `HTTPS` | activé | `off` pour désactiver le HTTPS |
| `DATA_DIR` | `data/` | Base SQLite et certificats |
| `AUTH` | `off` | `on` pour exiger des comptes |
| `ADMIN_PIN` | aléatoire | Code PIN du premier compte `admin` |
| `GEMINI_API_KEY` | — | Clé Google AI Studio : active la reconnaissance visuelle par Gemini |
| `GEMINI_MODEL` | `gemini-4-hydrogen` | Modèle Gemini utilisé |
| `GEMINI_FALLBACK_MODELS` | `gemini-flash-lite-latest,gemini-3.5-flash` | Modèles de secours, séparés par des virgules, essayés si le premier est saturé ou indisponible ; vide pour n'en garder aucun |
| `VISION` | — | `on` pour activer la reconnaissance par Claude avec `ant auth login`, `off` pour couper toute reconnaissance |
| `ANTHROPIC_API_KEY` | — | Clé API Anthropic, alternative à `ant auth login` |

## Développement

```bash
npm run typecheck
npm test             # vitest : calendrier, fragments, appariement, durées, CSV, inventaire, exports, observatoire, cloisonnement
```

Organisation du code :

- `src/lib/` : calculs purs (appariement, analyse, ratios, indicateurs, exports, observatoire) ; le serveur les réutilise via `src/server-entry.ts` ;
- `src/db/` : stockage local (Dexie) et synchronisation ;
- `src/field/` : application terrain ;
- `src/pages/` et `src/analysis/` : écrans ;
- `server/` : API Express, SQLite (`node:sqlite`), WebSocket, vision.

Fonds de carte : © IGN (Géoplateforme) et © contributeurs OpenStreetMap. Méthode : guide CERTU des enquêtes de stationnement.
