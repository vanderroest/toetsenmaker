# Toetsenmaker

Webapplicatie waarmee de sectie economie/bedrijfseconomie toetsen en proeftoetsen samenstelt uit twee strikt gescheiden vraagbanken, in de opmaak van het centraal examen, met export naar Word.

- **Frontend:** statische pagina's (deze repository), gehost via GitHub Pages.
- **Database:** Supabase, schema `toetsenmaker` (zie `sql/001_schema.sql`). De scheiding tussen toets- en proefbank wordt in de database afgedwongen.
- **Vraagbank:** wordt gevuld via *Beheer → Importbestanden inlezen* met de bestanden uit *Claude outputs*. Er staan **geen toetsvragen** in deze repository.

## Fase 1 (deze versie)
- Toetsen en proeftoetsen maken, ordenen in mappen, dupliceren, archiveren.
- Vraagbank doorzoeken op vak, leerjaar, lesbrief, hoofdstuk, leerdoel, label en soort opgave (centraal examen of examenstijl); opgaven in examenopmaak bekijken met antwoordmodel.
- Opgaven aan een toets toevoegen, volgorde wijzigen, losse vragen weglaten (minimaal twee per opgave), dubbelingswaarschuwing.
- Word-export: toets (met voorblad), uitwerkbijlage, antwoordmodel en toetsmatrijs.
- Markeren als afgenomen; vrijgeven van toetsopgaven naar de proefbank (eenrichtingsverkeer).

## Lokaal testen
`test/demo.html` gebruikt een testdatabase in het geheugen (`test/mock.js`) en heeft geen internetverbinding nodig.
