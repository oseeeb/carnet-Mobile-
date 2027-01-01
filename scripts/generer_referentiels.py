"""Génère src/donnees/referentiels.json depuis docs/specs/referentiels.db (lecture seule)."""
import json, sqlite3, pathlib
racine = pathlib.Path(__file__).resolve().parent.parent
c = sqlite3.connect(f"file:{racine}/docs/specs/referentiels.db?mode=ro&immutable=1", uri=True)
c.row_factory = sqlite3.Row
lire = lambda t: [dict(r) for r in c.execute(f"select * from {t}")]
liste = lambda s: [x for x in (s or "").split("|") if x]
medicaments = []
for m in lire("medicament"):
    dosages = liste(m["dosages_courants"])
    if m["code"] == "MED068":  # colonnes décalées d'un cran dans la source : pas de dosage réel
        dosages = []
    medicaments.append(dict(code=m["code"], dci=m["dci"], classe=m["classe"], noms=liste(m["noms_commerciaux"]),
                            formes=liste(m["formes"]), dosages=dosages))
ref = dict(
    version=next(r["valeur"] for r in lire("meta") if r["cle"] == "version"),
    vaccins=[dict(code=v["code"], nom=v["nom"], maladies=v["maladies_ciblees"]) for v in lire("vaccin")],
    echeances=[dict(pays=e["pays"], vaccin=e["vaccin_code"], dose=e["dose_numero"], ageJours=e["age_cible_jours"],
                    ageLibelle=e["age_libelle"], tolerance=e["tolerance_jours"], statut=e["statut"])
               for e in lire("echeance_vaccinale")],
    medicaments=medicaments)
(racine / "src/donnees/referentiels.json").write_text(json.dumps(ref, ensure_ascii=False, indent=1) + "\n", encoding="utf8")
print({k: len(v) for k, v in ref.items() if k != "version"})
