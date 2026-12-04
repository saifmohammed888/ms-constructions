import { z } from "zod";

// The web app only reads project data; Claude writes it through the MCP server.
// Sign-in is the one form left here.
export const loginSchema = z.object({
  password: z.string().min(1),
});
