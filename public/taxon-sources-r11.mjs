export function taxonSources(n) {
    const name = n.scientific;
    if (!name || n.hidden) return [];
    const q = encodeURIComponent(name), links = [];
    if (n.ncbi && /^\d+$/.test(String(n.ncbi))) links.push({
        name: "NCBI Taxonomy",
        url: "https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?id=" + n.ncbi
    });
    links.push({
        name: "Найти в GBIF",
        url: "https://www.gbif.org/species/search?q=" + q,
        search: true
    });
    if (n.group === "plants") links.push({
        name: "Найти в POWO",
        url: "https://powo.science.kew.org/results?q=" + q,
        search: true
    });
    if ([ "molluscs", "cephalopods", "crustaceans", "corals", "jellyfish", "sponges", "echinoderms" ].includes(n.group) || /^(Octopus|Sepia|Loligo|Nautilus|Mollusca|Cephalopoda|Gastropoda|Bivalvia)/.test(name)) links.push({
        name: "Найти в WoRMS",
        url: "https://www.marinespecies.org/aphia.php?p=taxlist&tName=" + q,
        search: true
    });
    return links;
}