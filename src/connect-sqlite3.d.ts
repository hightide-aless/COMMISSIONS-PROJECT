declare module "connect-sqlite3" {
  import type { Store } from "express-session";
  import type { SessionOptions } from "express-session";

  function connectSqlite3(session: typeof import("express-session")): Store;
  export = connectSqlite3;
}
