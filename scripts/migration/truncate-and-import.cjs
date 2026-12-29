// SPÆRRET (29/12-2026). Scriptet tømte hele login-databasen (brugere, skoler, medlemskaber, sessioner
// og adgangskoder) og importerede derefter stack-export.json. Flytningen væk fra Stack er afsluttet,
// og en ny kørsel ville slette alle nuværende logins. Den gamle kode ligger i git-historikken.
console.error(
  "Spærret: flytningen fra Stack er afsluttet, og scriptet ville slette alle brugere, skoler og logins. Der er ikke slettet eller ændret noget.",
);
process.exit(1);
