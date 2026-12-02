import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, apiFetchBinary, apiFetchText, apiFetchWithCookies, ApiError } from "./api-client";

describe("apiFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the parsed JSON body on success", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiFetch<{ status: string }>("/health");

    expect(result).toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3001/health",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("throws an ApiError with the response status on a non-2xx response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Unauthorized", { status: 401 })),
    );

    await expect(apiFetch("/auth/me")).rejects.toThrow(ApiError);
  });

  it("returns undefined for a 204 No Content response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 204 })),
    );

    const result = await apiFetch("/auth/logout", { method: "POST" });

    expect(result).toBeUndefined();
  });

  it("returns the Set-Cookie lines alongside the body", async () => {
    const headers = new Headers();
    headers.append("Set-Cookie", "access_token=abc; Max-Age=900; Path=/; HttpOnly");
    headers.append("Set-Cookie", "refresh_token=def; Max-Age=2592000; Path=/auth; HttpOnly");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ id: "u1" }), { status: 200, headers })),
    );

    const result = await apiFetchWithCookies<{ id: string }>("/auth/login", { method: "POST" });

    expect(result.data).toEqual({ id: "u1" });
    expect(result.setCookies).toEqual([
      "access_token=abc; Max-Age=900; Path=/; HttpOnly",
      "refresh_token=def; Max-Age=2592000; Path=/auth; HttpOnly",
    ]);
  });
});

describe("apiFetchText", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the raw body", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("\uFEFFposition,company\r\n", { status: 200 })));

    await expect(apiFetchText("/applications/export")).resolves.toBe("\uFEFFposition,company\r\n");
  });

  it("throws an ApiError on a non-2xx response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Unauthorized", { status: 401 })));

    await expect(apiFetchText("/applications/export")).rejects.toThrow(ApiError);
  });
});

describe("request bodies and binary responses", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends JSON with a JSON content type but leaves FormData to fetch", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/json", { method: "POST", body: "{}" });
    await apiFetch("/upload", { method: "POST", body: new FormData() });

    const headersOf = (call: number) => (fetchMock.mock.calls[call] as unknown as [string, RequestInit])[1].headers;
    expect(headersOf(0)).toEqual({ "Content-Type": "application/json" });
    expect(headersOf(1)).toEqual({});
  });

  it("returns the raw response for downloads and still throws on errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Type": "image/png" } })),
    );
    const res = await apiFetchBinary("/file");
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));

    vi.stubGlobal("fetch", vi.fn(async () => new Response("Not found", { status: 404 })));
    await expect(apiFetchBinary("/file")).rejects.toThrow(ApiError);
  });
});
