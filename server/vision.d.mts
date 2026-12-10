/** Types du module de reconnaissance visuelle (server/vision.mjs), pour les tests TypeScript. */
export type VisionResult = { status: number; body: Record<string, unknown> };
export function visionProvider(): "gemini" | "claude" | null;
export function visionEnabled(): boolean;
export function describeVehicle(imageBase64: unknown): Promise<VisionResult>;
export function detectSpots(imageBase64: unknown, meta?: { width?: number; height?: number; mpp?: number }): Promise<VisionResult>;
export function resetGeminiState(): void;
