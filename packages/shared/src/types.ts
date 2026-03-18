import { z } from "zod";

export const SessionStatus = z.enum([
  "running",
  "stopped",
  "restarting",
  "error",
]);
export type SessionStatus = z.infer<typeof SessionStatus>;

export const SandboxPathSchema = z.object({
  path: z.string().startsWith("/"),
  writable: z.boolean(),
});
export type SandboxPath = z.infer<typeof SandboxPathSchema>;

export const SessionSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  status: SessionStatus,
  workingDirectory: z.string(),
  additionalPaths: z.array(SandboxPathSchema).optional(),
  createdAt: z.number(),
  lastActiveAt: z.number(),
});
export type Session = z.infer<typeof SessionSchema>;

export const CreateSessionSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  workingDirectory: z.string().startsWith("/"),
  additionalPaths: z.array(SandboxPathSchema).optional(),
});
export type CreateSession = z.infer<typeof CreateSessionSchema>;

export const ResizePayload = z.object({
  cols: z.number().int().min(1).max(500),
  rows: z.number().int().min(1).max(500),
});
export type ResizePayload = z.infer<typeof ResizePayload>;
