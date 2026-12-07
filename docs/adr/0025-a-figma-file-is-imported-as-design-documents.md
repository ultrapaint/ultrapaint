# A Figma file is imported by fixed rules, and its components are mapped by an agent

A `.fig` file holds what a page document needs except which of this repository's components a
Figma component stands for. So the file is converted by rules, and the mapping is an agent's.

## The file is read by rules, in a pure package

`@ultrapaint/figma-import` reads a `.fig` with `openfig-core` and converts a frame to a page
document with no judgement; it is pure and synchronous, reached only through
`FigmaImportService`. What the page format cannot hold is approximated and reported as warnings;
the format gains nothing for Figma.

## Each Figma component is mapped, expanded or skipped

The import keeps one decision per Figma component: *component*, *expand* or *skip*. An instance
with none yet is expanded and counted, so a page can be written before every decision is made. An
`/import-figma` thread decides with `map_figma_component`, which refuses a component the
repository lacks, and asks the person with `ask_user` (ADR 0003) where names leave a doubt.
