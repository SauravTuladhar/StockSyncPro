import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "./app";

// app.ts transitively imports every route module, each of which imports the `prisma`
// singleton from ./lib/prisma. Mock it out so importing the app never constructs a real
// PrismaClient (and can never reach the real Supabase database) - GET /api/health doesn't
// touch the database anyway, but nothing else in the require graph should either.
// vi.mock calls are hoisted above these imports by vitest, so `app` is built against the mock.
vi.mock("./lib/prisma", () => ({ prisma: {} }));

describe("GET /api/health", () => {
  it("responds 200 with ok: true", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});
