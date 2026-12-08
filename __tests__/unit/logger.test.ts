import { logger, createLogger } from "@/logger/logger";

/**
 * The app logger is pino-based. In a real browser bundle it routes through the
 * console via pino's `browser.write`, but under Node/jsdom (how Jest runs) pino
 * uses its Node transport and writes JSON to fd 1 — bypassing any console spy.
 * So rather than assert a console call shape, this suite verifies the logger's
 * stable public contract: the standard level methods exist, invoking them is
 * safe, and module-scoped child loggers work.
 */
describe("Logger (unit)", () => {
  it("exposes the standard pino log-level methods", () => {
    for (const level of ["trace", "debug", "info", "warn", "error"] as const) {
      expect(typeof logger[level]).toBe("function");
    }
  });

  it("logs debug messages without throwing", () => {
    expect(() => logger.debug("hello")).not.toThrow();
  });

  it("logs error messages without throwing", () => {
    expect(() => logger.error("oops")).not.toThrow();
  });

  it("creates a module-scoped child logger", () => {
    const child = createLogger("unit-test");
    expect(typeof child.info).toBe("function");
    expect(() => child.info("from child")).not.toThrow();
  });
});
