-- v4.1: ttsHorizon is now the risk appetite RA on the TTS scale; psi is normalised (psiC = 1); FORGE sigmoid width delta = 0.25
ALTER TABLE "Calibration" ALTER COLUMN "psiC" SET DEFAULT 1.0;
ALTER TABLE "Calibration" ALTER COLUMN "delta" SET DEFAULT 0.25;
ALTER TABLE "Calibration" ALTER COLUMN "ttsHorizon" SET DEFAULT 5.0;
