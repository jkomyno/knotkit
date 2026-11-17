# Provenance and terms

This directory holds two networks from the 9th DIMACS Implementation Challenge on shortest paths, unmodified.

## Where they came from

The challenge site was `http://www.diag.uniroma1.it/~challenge9/`. That path is gone as of 2026, so both files were
downloaded from the Internet Archive's capture of it. Each `shasum` in `__tests__/dataset/fixtures.test.ts` pins the
bytes this directory holds, so a re-download can be checked rather than trusted.

| File                    | Challenge tool | Archive capture                                                                                                         |
| ----------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `rome99.gr` (135,634 B) | `ch9-1.1`      | `http://web.archive.org/web/20240913174925/http://www.diag.uniroma1.it/~challenge9/data/rome/rome99.gr`                 |
| `USA-road-d.NY.gr.gz`   | `ch9-1.1`      | `http://web.archive.org/web/20251014180006/http://www.diag.uniroma1.it/~challenge9/data/USA-road-d/USA-road-d.NY.gr.gz` |

`rome99.gr` is the plain text the challenge published, 3,353 vertices and 8,870 edges. `USA-road-d.NY.gr.gz` is kept
gzipped exactly as published, 3,667,907 bytes, and decompresses to 14,437,459 bytes holding 264,346 vertices and 733,846
edges. The gzip member carries the 2006 timestamp of the challenge's own packaging.

## Terms

The challenge's download page states, in its first paragraph:

> Unless otherwise stated, the files available at this page contain data/software in the public domain and can be freely
> downloaded.

Nothing on either network's page states otherwise, so both files are vendored here under those terms.

The New York network is derived from a U.S. federal source. The challenge's TIGER/Line page describes the collection it
came from:

> United States Road Networks (TIGER/Line). Assembled by Dominik Schultes, Universität Karlsruhe (TH), Germany,
> October 2005. Source: UA Census 2000 TIGER/Line Files, U.S. Census Bureau, Washington, DC, Geography Division.

The Rome network's own header records who contributed it:

```text
c Directed road network of the city of Rome (1999)
c Edge costs are physical distances in meters
c Contributed by:
c     Gianni Storchi, Univ. Rome "La Sapienza"
c     Paolo Dell'Olmo, Univ. Rome "La Sapienza"
c     Monica Gentili, Univ. Salerno
c Converted in DIMACS Challenge 9 format by:
c     Umberto Ferraro Petrillo
c     Univ. Rome "La Sapienza"
```

Both files state one known defect of their own. The challenge's download page warns that "the data has numerous errors,
in particular gaps in major highways and bridges", and says this "may result in routes that are very different from
reality". A shortest path over these files is a shortest path through the file. It is not a driving route.
