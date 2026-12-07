# Verifica XML FatturaPA

`Schema_VFPA12_v1.2.4.xsd` è lo schema ufficiale FatturaPA 1.2.4 (Agenzia delle Entrate).
`xmldsig-stub.xsd` sostituisce lo schema della firma XML (non serve: NestIN non firma le fatture).

```
npm run check:fatturapa
```

genera XML di prova con il codice vero (`apps/nestin/src/exporters.ts`, dati demo) e li valida con `xmllint`.
Lo schema controlla la forma; i controlli dello SdI sul contenuto (es. codice fiscale esistente) restano a parte.
