declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    ABC_SYNC?: DurableObjectNamespace;
    BUCKET?: R2Bucket;
    RESULTS_OWNER_EMAIL?: string;
  }
}
