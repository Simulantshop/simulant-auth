/**
 * Nøglehandlinger pr. app – grundlaget for "fremgang" i My Simulant.
 * Én fil pr. app (<app>.ts), så apps kan tilføje deres egne uden
 * konflikter. Action-navnene skal svare præcis til det appen logger
 * med recordActivity.
 */
import type { AppCatalog } from "../activity-logic";
import { expense } from "./expense";
import { nordbank } from "./nordbank";
import { task } from "./task";
import { shipping } from "./shipping";
import { simulishop } from "./simulishop";
import { skat } from "./skat";
import { simdesk } from "./simdesk";
import { klaviyo } from "./klaviyo";
import { insurance } from "./insurance";
import { salary } from "./salary";

import { pos } from "./pos";
import { virk } from "./virk";
import { nemrefusion } from "./nemrefusion";
import { simsign } from "./simsign";
import { forhandler } from "./forhandler";
import { teachbase } from "./teachbase";
import { chat } from "./chat";
const CATALOGS: AppCatalog[] = [nordbank, task, expense, shipping, simulishop, skat, klaviyo, insurance, salary, simdesk, pos, virk, nemrefusion, simsign, forhandler, teachbase, chat];

export const ACTIVITY_CATALOG: Record<string, AppCatalog> = Object.fromEntries(CATALOGS.map((c) => [c.app, c]));
export type { AppCatalog, KeyAction } from "../activity-logic";
