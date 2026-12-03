# Selection catalog R53: sources and limits

The optional catalog is a set of source records, not a complete register of all
breeds and cultivars. None of the imported dates is used as a date of origin.
The `breedParents` entries are VBO `is_a` or Wikidata P279 classifications;
they are not proof of a one-parent genetic pedigree. Parent edges are retained
only when both records occur under one host and have one admissible parent;
cycles and conflicting mappings are held. Cat and cultivar entries remain
unconnected when the source does not establish an appropriate classification.

- Base: `public/selection-catalog-r51.json` from revision
  `fe5e8112575d82a32e6eefe4c5aafdd9900c66a1`, copied byte for byte to
  `work/selection-r52-base.json` (SHA-256
  `7f3f0f5cbe24078c5c9c2a2c337fab22c8ea24893650cedf48319bec42964986`).
- VBO `v2026-04-15` is CC BY 4.0. The previously reviewed recognized dog/cat
  records remain; direct classifications between them are added. Taxon names
  and recognition do not establish the date, status, or genetic origin of a
  breed. The full ontology contains many more records than this selected subset.
- Wikidata structured data is CC0. The pinned WDQS JSON snapshots include the
  `P13612` host and explicit breed types, or specific reviewed horse, sheep,
  goat, pig, and chicken breed types. Conflicting or ambiguous host claims are
  held; cattle-type alone was not treated as an unambiguous *Bos taurus* host.
  Sources, snapshot hashes, and the NCBI identity crosswalk are in the catalog.
  Chicken breeds are labelled as domestic breeds under *Gallus gallus*, which
  also includes wild birds in NCBI; no domestic ancestor is implied to be wild.
- The UK FAnGR 2025 livestock CSV and 2023 poultry ODS are published under the
  Open Government Licence v3. The former is restricted to mapped domestic
  hosts; chicken and turkey sheets use the first published-breed table only.
  Duck and goose sheets are held because domestic breeds can have different
  species of origin. A registry entry does not prove a present-day population.
- The EU open-data ZIP is under the European Commission reuse notice. Its
  included `rdf_plantcat.jsonld` contains variety record update dates through
  2020, not a guarantee of currency. Only the record identifier, preferred
  variety name, registry deletion flag, and explicit taxonomic parent are
  imported. Maintainer, address and other person data are not imported. A
  deleted registry entry is not treated as an extinct cultivar. The separate
  EU 2023 PDF extracts and USDA certificates remain historical snapshots.
- Duplicate labels are held for identity review rather than asserted to be
  identical or different cultivars. Unmapped or ambiguous host names, hybrids
  without a unique host, and source records without usable names are held.
  The catalogs cannot establish worldwide completeness, contemporary registry
  status, or the date when any given breed or cultivar first appeared.

Rebuild, after supplying the SHA-pinned `work/selection-r52-base.json`, VBO,
Wikidata, FAnGR, poultry ODS and EU ZIP inputs named in the scripts:

```
python scripts/build-selection-r53.py
python scripts/augment-selection-eu-open-r53.py
```

The first script checks the base and downloaded source hashes; the second
checks the EU ZIP hash. Source snapshots stay under `work/` locally; only the
filtered output `public/selection-catalog-r51.json` is served.
