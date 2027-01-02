import { DurableObject } from "cloudflare:workers";

const CONTAINER_PORT = 3001;
const STARTUP_TIMEOUT_MS = 180_000;
const RETRY_INTERVAL_MS = 1_000;
const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1_000;

export class ChatBeeBackend extends DurableObject {
  starting;

  async fetch(request) {
    await this.ensureContainerReady();

    const originalUrl = new URL(request.url);
    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    forwarded.headers.delete("host");
    // Express is behind this Worker. Restore the public request metadata so
    // secure session cookies and per-client rate limits behave correctly.
    forwarded.headers.set("x-forwarded-proto", originalUrl.protocol.replace(":", ""));
    forwarded.headers.set("x-forwarded-host", originalUrl.host);
    const clientIp = request.headers.get("cf-connecting-ip");
    if (clientIp) forwarded.headers.set("x-forwarded-for", clientIp);

    return this.ctx.container.getTcpPort(CONTAINER_PORT).fetch(forwarded);
  }

  async ensureContainerReady() {
    if (this.starting) return this.starting;
    this.starting = this.startAndWaitForHealth().finally(() => {
      this.starting = undefined;
    });
    return this.starting;
  }

  async startAndWaitForHealth() {
    const container = this.ctx.container;

    if (!container.running) {
      const required = [
        "AUTH_SECRET",
        "DATABASE_URL",
        "S3_BUCKET",
        "S3_ENDPOINT",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
      ];
      const missing = required.filter((name) => !this.env[name]);
      if (missing.length) {
        throw new Error("ChatBee runtime secrets are missing: " + missing.join(", "));
      }

      container.start({
        image: container.images.base,
        instance: "lite",
        enableInternet: true,
        env: {
          NODE_ENV: "production",
          PORT: String(CONTAINER_PORT),
          AUTH_SECRET: this.env.AUTH_SECRET,
          DATABASE_URL: this.env.DATABASE_URL,
          PGSSLMODE: this.env.PGSSLMODE || "require",
          S3_BUCKET: this.env.S3_BUCKET,
          S3_ENDPOINT: this.env.S3_ENDPOINT,
          S3_ACCESS_KEY_ID: this.env.S3_ACCESS_KEY_ID,
          S3_SECRET_ACCESS_KEY: this.env.S3_SECRET_ACCESS_KEY,
          DEFAULT_S3_REGION: "auto",
        },
      });
    }

    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
    const port = container.getTcpPort(CONTAINER_PORT);
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    let lastError;

    while (Date.now() < deadline) {
      try {
        const response = await port.fetch("http://container/chatapi/health");
        if (response.ok) return;
        lastError = new Error("ChatBee health check returned HTTP " + response.status);
      } catch (error) {
        lastError = error;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_INTERVAL_MS));
    }

    throw new Error("ChatBee container did not become healthy: " + String(lastError || "startup timeout"));
  }
}

export default {
  async fetch(request, env) {
    const id = env.CHATBEE_BACKEND.idFromName("chatbee-production");
    return env.CHATBEE_BACKEND.get(id).fetch(request);
  },
};
