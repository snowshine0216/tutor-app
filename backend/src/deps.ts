import type { Config } from './config';
import type { Db } from './store/db';

export type AppDeps = { config: Config; db: Db };
