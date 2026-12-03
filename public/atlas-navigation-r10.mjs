const definitions = [ [ "plants", "Растения", [ "Chlorophyta", "Embryophyta", "Bryophyta", "Marchantiophyta", "Anthocerotophyta", "Lycopodiophyta", "Polypodiopsida", "Monilophyta", "Gymnospermae", "Pinophyta", "Cycadophyta", "Ginkgophyta", "Angiospermae", "Magnoliophyta" ] ], [ "fungi", "Грибы", [ "Basidiomycota", "Ascomycota", "Chytridiales", "Mucoromycotina", "Glomeromycota", "Microsporidia", "Blastocladiales" ] ], [ "molluscs", "Моллюски", [ "Gastropoda", "Bivalvia", "Cephalopoda", "Polyplacophora", "Scaphopoda", "Solenogastres", "Caudofoveata", "Monoplacophora" ] ], [ "arthropods", "Членистоногие", [ "Insecta", "Arachnida", "Myriapoda", "Crustacea", "Trilobita" ] ], [ "vertebrates", "Позвоночные", [ "Petromyzontiformes", "Gnathostomata", "Chondrichthyes", "Actinopterygii", "Sarcopterygii", "Tetrapoda" ] ], [ "crocodiles", "Крокодилы", [ "Alligatoridae", "Crocodylidae", "Gavialidae", "Alligator", "Crocodylus", "Alligator mississippiensis", "Alligator sinensis" ] ], [ "sauropsids", "Завропсиды", [ "Testudines", "Squamata", "Archosauria", "Crocodylia", "Dinosauria", "Aves" ] ], [ "dinosaurs", "Динозавры и птицы", [ "Theropoda", "Sauropoda", "Ornithischia", "Tyrannosaurus", "Triceratops", "Stegosaurus", "Aves" ] ], [ "birds", "Птицы", [ "Passeriformes", "Psittaciformes", "Strigiformes", "Spheniscidae", "Palaeognathae", "Piciformes", "Accipitriformes", "Columbiformes", "Cuculiformes", "Procellariiformes", "Falconiformes" ] ], [ "mammals", "Млекопитающие", [ "Monotremata", "Marsupialia", "Placentalia", "Primates", "Rodentia", "Chiroptera", "Carnivora", "Cetartiodactyla" ] ], [ "primates", "Приматы", [ "Strepsirrhini", "Haplorhini", "Lemuriformes", "Chiromyiformes", "Lorisiformes", "Tarsiiformes", "Platyrrhini", "Catarrhini", "Cercopithecoidea", "Hominoidea", "Hominidae", "Pongo", "Gorilla", "Pan", "Macaca" ] ], [ "hominids", "Ветвь человека", [ "Sahelanthropus tchadensis", "Orrorin tugenensis", "Ardipithecus", "Australopithecus", "Paranthropus", "Homo", "Homo neanderthalensis", "Homo sapiens" ] ], [ "bears", "Медвежьи", [] ], [ "cats", "Кошачьи", [ "Felinae", "Pantherinae", "Panthera", "Felis", "Lynx", "Acinonyx", "Neofelis" ] ], [ "dogs", "Псовые", [ "Canis", "Vulpes", "Urocyon", "Lycaon", "Cuon", "Otocyon", "Nyctereutes", "Chrysocyon", "Speothos", "Canis familiaris" ] ] ];

export const coniferChoices = [ {
    id: "conifers",
    name: "Хвойные: описание и видео",
    cardOnly: true
}, {
    id: "ott4736806",
    name: "Сосны и их родственники (Pinales)"
}, {
    id: "ott5435764",
    name: "Кипарисы и их родственники (Cupressales)"
}, {
    id: "ott5435765",
    name: "Араукарии и их родственники (Araucariales)"
} ];

export function navigationGroups(nodes) {
    const byScience = new Map([ ...nodes.values() ].filter(n => !n.hidden).map(n => [ n.scientific, n ]));
    const below = (id, root) => {
        const seen = new Set;
        while (id && !seen.has(id)) {
            if (id === root) return true;
            seen.add(id);
            id = nodes.get(id)?.parent;
        }
        return false;
    };
    const groups = [ {
        id: "micro",
        title: "Микромир",
        root: null,
        options: [ "bacteria", "archaea", "eukaryotes" ].map(id => nodes.get(id)).filter(Boolean)
    } ];
    for (const [id, title, names] of definitions) {
        if (!nodes.has(id)) continue;
        let options = names.map(s => byScience.get(s)).filter(n => n && n.id !== id && below(n.id, id));
        if (id === "bears") options = [ ...nodes.values() ].filter(n => n.rank === "species" && n.confirmedExtantFromMDD && !n.extinct && below(n.id, id)).sort((a, b) => a.name.localeCompare(b.name, "ru"));
        groups.push({
            id: id,
            title: title,
            root: id,
            options: [ nodes.get(id), ...new Map(options.map(n => [ n.id, n ])).values() ]
        });
        if (id === "plants" && nodes.has("conifers")) groups.push({
            id: "conifers",
            title: "Хвойные",
            root: null,
            relatedRoots: coniferChoices.slice(1).map(n => n.id),
            options: coniferChoices
        });
    }
    return groups;
}