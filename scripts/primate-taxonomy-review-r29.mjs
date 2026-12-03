const mdd = "https://www.mammaldiversity.org/taxon/1000718/";

const iczn = "https://www.iczn.org/outreach/faqs";

const historical = new Map([ [ "pbdb399799", "Homo sapiens afer" ], [ "pbdb399796", "Homo sapiens americanus" ], [ "pbdb399798", "Homo sapiens asiaticus" ], [ "pbdb399797", "Homo sapiens europaeus" ], [ "pbdb399795", "Homo sapiens ferus" ], [ "pbdb399800", "Homo sapiens monstrosus" ] ]);

const primateAliases = new Map([ [ "pbdb236878", [ "Troglodytes vellerosus", "ott417950", "Pan troglodytes", "1000720" ] ], [ "pbdb157894", [ "Troglodytes niger", "ott417950", "Pan troglodytes", "1000720" ] ], [ "pbdb236879", [ "Anthropopithecus ellioti", "ott417950", "Pan troglodytes", "1000720" ] ], [ "pbdb236871", [ "Pan africanus", "ott417950", "Pan troglodytes", "1000720" ] ], [ "pbdb232973", [ "Gorilla gigas", "ott417965", "Gorilla gorilla", "1000717" ] ], [ "pbdb232976", [ "Gorilla (Pseudogorilla) ellioti", "ott417965", "Gorilla gorilla", "1000717" ] ], [ "pbdb232975", [ "Pseudogorilla mayema", "ott417965", "Gorilla gorilla", "1000717" ] ], [ "pbdb237579", [ "Simia albimana", "ott995038", "Hylobates lar", "1000732" ] ], [ "pbdb232342", [ "Pithecus variegatus", "ott995038", "Hylobates lar", "1000732" ] ], [ "pbdb238892", [ "Hylobates unko", "ott166550", "Hylobates agilis", "1000728" ] ], [ "pbdb232340", [ "Hylobates leuciscus", "ott732213", "Hylobates moloch", "1000733" ] ], [ "pbdb238907", [ "Hylobates niger", "ott180370", "Nomascus concolor", "1000737" ] ], [ "pbdb238906", [ "Hylobates harlani", "ott180370", "Nomascus concolor", "1000737" ] ] ]);

const disputed = new Map([ [ "pbdb104117", "Pan satyrus" ], [ "pbdb104116", "Homo troglodytes" ] ]);

const byAccepted = new Map;

for (const alias of primateAliases.values()) {
    const list = byAccepted.get(alias[1]) || [];
    list.push(alias);
    byAccepted.set(alias[1], list);
}

const explanation = "Исторические названия afer, americanus, asiaticus и europaeus в MDD сведены к виду Homo sapiens. Названия ferus и monstrosus в классификации Линнея не обозначают самостоятельные современные подвиды; согласно ICZN, они не являются доступными зоологическими названиями. Исходные записи сохранены, но отдельные современные ветви для них не рисуются.";

const append = (old, text) => old?.includes(text) ? old : [ old, text ].filter(Boolean).join(" ");

export function reviewPrimateName(node) {
    if (!node) return node;
    if (node.ott === 83926 && /(?:^|,)infraspecific(?:,|$)/.test(node.sourceFlags || "") && [ "Homo neanderthalensis", "Homo sapiens neanderthalensis" ].includes(node.scientific)) return {
        ...node,
        id: "ott83926",
        name: "Homo sapiens neanderthalensis",
        scientific: "Homo sapiens neanderthalensis",
        hidden: true,
        historicalName: true,
        aliasOf: "neanderthal",
        synonymSource: "https://humanorigins.si.edu/evidence/human-fossils/species/homo-neanderthalensis",
        note: "В этой версии неандертальцы показаны как отдельная родственная ветвь рода Homo; таксономический ранг обсуждается."
    };
    if (node.ott === 933436 && node.scientific === "Homo sapiens subsp. 'Denisova'") return {
        ...node,
        hidden: true,
        historicalName: true,
        aliasOf: "denisovan",
        synonymSource: "https://www.nature.com/articles/nature09710",
        note: "Денисовцы показаны как отдельная родственная линия рода Homo; их формальный таксономический ранг остаётся предметом исследования."
    };
    const expected = historical.get(node.id);
    if (expected && node.scientific === expected) return {
        ...node,
        hidden: true,
        historicalName: true,
        aliasOf: "sapiens",
        synonymSource: mdd,
        historicalTaxonomySource: iczn,
        note: "Историческая классификация Homo sapiens; эта запись не является отдельной современной эволюционной ветвью."
    };
    const alias = primateAliases.get(node.id);
    if (alias && node.scientific === alias[0]) return {
        ...node,
        hidden: true,
        historicalName: true,
        aliasOf: alias[1],
        synonymSource: "https://www.mammaldiversity.org/taxon/" + alias[3] + "/",
        note: "Историческое название: PBDB и MDD связывают его с " + alias[2] + ". Отдельная современная ветвь не рисуется."
    };
    if (disputed.has(node.id) && disputed.get(node.id) === node.scientific) return {
        ...node,
        hidden: true,
        historicalName: true,
        aliasOf: null,
        note: "Историческое название с неоднозначным или недействительным положением в источниках; отдельная современная ветвь не показана."
    };
    if (node.id === "sapiens" && node.scientific === "Homo sapiens") return {
        ...node,
        synonymSource: mdd,
        historicalTaxonomySource: iczn,
        topologyNote: append(node.topologyNote, explanation)
    };
    if (node.id === "pbdb91596" && node.scientific === "Homo sapiens idaltu") return {
        ...node,
        synonymSource: mdd,
        topologyNote: append(node.topologyNote, "Древнее название для ископаемых остатков; статус как отдельного подвида обсуждается, а MDD относит название к Homo sapiens.")
    };
    const names = byAccepted.get(node.id);
    if (names?.length && names[0][2] === node.scientific) return {
        ...node,
        synonymSource: "https://www.mammaldiversity.org/taxon/" + names[0][3] + "/",
        topologyNote: append(node.topologyNote, "Некоторые исторические названия этой группы в PBDB и MDD сведены к " + node.scientific + " и не показаны отдельными современными ветвями: " + names.map(x => x[0]).join(", ") + ".")
    };
    return node;
}