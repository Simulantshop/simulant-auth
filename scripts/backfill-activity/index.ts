import type { Extractor } from "./types";
import { chat } from "./chat";
import { expense } from "./expense";
import { forhandler } from "./forhandler";
import { insurance } from "./insurance";
import { klaviyo } from "./klaviyo";
import { nemrefusion } from "./nemrefusion";
import { nordbank } from "./nordbank";
import { pos } from "./pos";
import { salary } from "./salary";
import { shipping } from "./shipping";
import { simdesk } from "./simdesk";
import { simsign } from "./simsign";
import { skat } from "./skat";
import { task } from "./task";
import { teachbase } from "./teachbase";
import { virk } from "./virk";

export const EXTRACTORS: Extractor[] = [nordbank, skat, expense, forhandler, shipping, klaviyo, task, simdesk, insurance, virk, nemrefusion, salary, teachbase, simsign, pos, chat];
