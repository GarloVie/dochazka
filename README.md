# Docházka EAH

Mobilní aplikace pro měsíční pracovní docházku s exportem do šablony eah-app.xlsx.

## Odeslání výkazu

Ve **Výkazu** tlačítko **PŘIPRAVIT E-MAIL** uloží do vybraného Gmail účtu koncept s výkazem ve formátu XLSX. Příjemce a text vycházejí z profilu docházky. Po uložení se zobrazí **ODESLAT E-MAIL**, které otevře přímo uložený koncept, pokud Gmail vrátí odkaz; jinak otevře Rozepsané. Odeslání provedete ručně. Stažení souboru a otevření e-mailu bez přílohy slouží jako náhradní možnosti.

## Faktura

V **Profil → Fakturační údaje** nastav dodavatele, odběratele a účet. Potom v **Výkaz → Fakturovat** načti naceněné textové PDF objednávky EAH z POHODY, zkontroluj řádky, datum vystavení a splatnost a tlačítkem **Otevřít fakturu** zobraz pracovní PDF přímo v aplikaci. Samostatné **Stáhnout** uloží tentýž návrh jako PDF; samotné otevření nic nestahuje. Oficiální číslo případně přepiš z evidence faktur. Aplikace fakturu automaticky nevystavuje ani neodesílá.

První verze: neplátce DPH, CZK, jedna položka na objednávku, maximálně 20 vstupů a 5 MB na PDF. Skeny, neznámé šablony nebo nepodporované rozložení se zadávají ručně. Automatický import kontroluje shodu IČO, ceny a součtu; při rozporu nedoplní vlastní hodnotu. Datum vystavení je předvolené na poslední den fakturovaného měsíce a splatnost na poslední den následujícího měsíce. Ve výkazu aktuálního nebo budoucího měsíce se předvolí poslední uzavřený měsíc. Při výběru staršího výkazu se použije jeho měsíc. Obě data lze upravit a import objednávek je nepřepisuje.

Import objednávek a tvorba PDF probíhají v prohlížeči bez AI. Příloha se předá Gmailu jen při výslovném uložení konceptu. Fakturační údaje se ukládají do místní zálohy spolu s docházkou; samotné objednávky a pracovní položky se neukládají. Po prvním načtení PWA jsou soubory ke čtení i tvorbě PDF předem v offline cache. Vlastní podklady neukládej do Git repozitáře.

Lokální náhled: `python3 -m http.server 8770 --bind 127.0.0.1`, pak `http://localhost:8770/dochazka-app/`.
Jednotkové testy: `node --test tests/*.test.mjs`.

V nastavení dodavatele a odběratele lze na výslovný klik načíst název, sídlo a případné DIČ z veřejného ARES. Prohlížeč při tom odešle jen zadané IČO, bez přihlašování a bez dat objednávek. Přepsání jiného už vyplněného údaje vyžaduje potvrzení ve formuláři. Plátcovství DPH, kontakt a bankovní údaje se nedoplňují. Bez internetu zůstává ruční zadání funkční.

Pod stažením je **PŘIPRAVIT K FAKTURACI**. Pro faktury jde v nastavení uložit nezávislý výchozí e-mail příjemce, předmět a text. Adresa pro docházku se nepoužije. Tlačítko nejprve zobrazí rozpracovanou zprávu. Teprve po výslovném potvrzení a přihlášení uloží PDF do konceptu vybraného účtu Gmail. Po uložení se zobrazí **POSLAT E-MAIL**, které otevře přímo uložený koncept, pokud Gmail vrátí odkaz; jinak otevře Rozepsané. Zprávu odešlete ručně. Tvorba náhledu a stažení zůstávají offline; k uložení konceptu je nutný internet a Gmail účet povolený v testovacím projektu Google.

## Odeslané faktury

V **Profil → Odeslané faktury** lze přidat PDF, otevřít nebo stáhnout uložené doklady a odebrat je z přehledu. Po ručním odeslání v Gmailu lze v aplikaci zvolit **ULOŽIT MEZI ODESLANÉ**. Ukládá se původní PDF z konceptu. Aplikace sama nečte, zda byl e-mail odeslaný. Přehled je jen v prohlížeči, nesynchronizuje se a PDF nejsou součástí zálohy docházky.

### Přímé otevření konceptu

Koncept s přílohou vždy vytvoří standardní Gmail API. Aplikace se pak pokusí načíst pouze metadata tohoto konceptu pomocí Google Gmail MCP metody `get_draft` a použít její `viewUrl`. Nevolá AI model, nezískává obsah pošty a zprávu neodesílá. Pokud služba či odkaz nejsou dostupné, nezakládá duplikát a nabídne Rozepsané. Přímý odkaz vyžaduje povolený Gmail MCP a OAuth klient způsobilý pro tuto službu podle [pokynů Googlu](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server).
