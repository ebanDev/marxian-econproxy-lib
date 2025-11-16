#!/usr/bin/env python3
"""
Taux d’exploitation marxiste – version étendue
"""
import io
import zipfile
import requests
from pathlib import Path

import pandas as pd
import matplotlib.pyplot as plt

# ── 1 : cache & utilitaires ────────────────────────────────────────────────────
CACHE = Path("./.cache")
CACHE.mkdir(exist_ok=True)

def load_dataset(ds: str, suf: str = "_CSV_FR") -> pd.DataFrame:
    """Charge un dataset INSEE : Parquet si présent, sinon téléchargement → Parquet."""
    pq = CACHE / f"{ds}{suf}.parquet"
    if pq.exists():
        return pd.read_parquet(pq)

    zf = CACHE / f"{ds}{suf}.zip"
    if not zf.exists():
        url = f"https://api.insee.fr/melodi/file/{ds}/{ds}{suf}"
        zf.write_bytes(requests.get(url, timeout=60).content)

    with zipfile.ZipFile(zf) as z:
        csv_name = next(n for n in z.namelist() if n.lower().endswith("_data.csv"))
        df = pd.read_csv(z.open(csv_name), sep=";", dtype=str)

    df.columns = df.columns.str.upper().str.strip()
    df = df.apply(lambda s: s.str.strip())
    df["OBS_VALUE"] = pd.to_numeric(df["OBS_VALUE"], errors="coerce")

    df.to_parquet(pq, compression="zstd")
    return df

def pivot(df: pd.DataFrame, **filters) -> pd.DataFrame:
    """Filtre les observations annuelles et pivote STO en colonnes."""
    cond = df["FREQ"].eq("A")
    for k, v in filters.items():
        if k in df.columns:
            cond &= df[k].isin(v)
    sub = (
        df.loc[cond, ["TIME_PERIOD", "STO", "OBS_VALUE"]]
        .groupby(["TIME_PERIOD", "STO"], as_index=False)
        .sum(numeric_only=True)
    )
    return (
        sub.pivot(index="TIME_PERIOD", columns="STO", values="OBS_VALUE")
        .astype(float)
        .sort_index()
    )

def zeros_like(idx):
    return pd.Series(0.0, index=idx)

# ── 2 : chargement ─────────────────────────────────────────────────────────────
agg = load_dataset("DD_CNA_AGREGATS")
br = load_dataset("DD_CNA_BRANCHES")
con = load_dataset("DD_CNA_CONSO_MENAGES_PRODUITS")

# ── 3 : noyau productif A‑J ───────────────────────────────────────────────────
core_codes = list("ABCDEFGHJ")
core = pivot(
    br,
    PRICES=["V"],
    UNIT_MEASURE=["XDC"],
    REF_SECTOR=["S11"],
    NAF2008=[f"A38_{c}" for c in core_codes],
    STO=["B2G", "D1"],
)

# ── 4 : part salariale du revenu mixte (Shaik & Tonak, 1994) ────────────────

alpha = 0.6
mixed_inc = pivot(
   agg, PRICES=["V"], UNIT_MEASURE=["XDC"],
   REF_SECTOR=["S14"], STO=["B3N"]
)["B3N"]

mixed_inc = mixed_inc.reindex(core.index, fill_value=0)

# ── 5 : agrégation finale productif = A‑J ──────────────────────────────────────
wages_prod = core["D1"] + alpha * mixed_inc
ebe_prod = core["B2G"]

ebe_ratio = ebe_prod.div(wages_prod)

# ── 6 : couches financières (divisées par wages_prod) ─────────────────────────
agg_S11 = pivot(
    agg,
    PRICES=["V"],
    UNIT_MEASURE=["XDC"],
    REF_SECTOR=["S11"],
    COUNTERPART_SECTOR=["S12", "S14", "S2"],
    STO=["B2G", "D1", "D4"],
)

# 6.1 Dividendes, rentes, intérêts reçus
div_code = "D42" if "D42" in agg["STO"].unique() else "D421"

divid = pivot(
    agg,
    PRICES=["V"],
    UNIT_MEASURE=["XDC"],
    REF_SECTOR=["S11"],
    COUNTERPART_AREA=["W0", "W2"],
    STO=[div_code],
)[div_code].div(wages_prod)

rent = pivot(
    agg,
    PRICES=["V"],
    UNIT_MEASURE=["XDC"],
    REF_SECTOR=["S11"],
    COUNTERPART_SECTOR=["S12", "S14", "S2"],
    STO=["D45"],
).get("D45", zeros_like(wages_prod.index)).div(wages_prod)

int_rec = pivot(
    agg,
    PRICES=["V"],
    UNIT_MEASURE=["XDC"],
    REF_SECTOR=["S11"],
    COUNTERPART_SECTOR=["S12", "S14", "S2"],
    STO=["D41R"],
).get("D41R", zeros_like(wages_prod.index)).div(wages_prod)

D4_tot = agg_S11["D4"].div(wages_prod)
other_rent = (D4_tot - (divid + rent + int_rec)).clip(lower=0)

# 6.2 Ponction financière ménages
int_pay = pivot(
    agg,
    UNIT_MEASURE=["XDC"],
    REF_SECTOR=["S14"],
    STO=["D41"],
)["D41"].div(wages_prod)

int_pay_snf = pivot(
    agg, PRICES=["V"], UNIT_MEASURE=["XDC"],
    REF_SECTOR=["S11"], STO=["D41"]
)["D41"].div(wages_prod)

mask = (
    (con["FREQ"] == "A") &
    (con["PRICES"] == "V") &
    (con["UNIT_MEASURE"] == "XDC") &
    (con["REF_SECTOR"].isin(["S14B","S14","S14_S15"])) &
    (con["STO"].isin(["P31", "P3", "P4"])) &
    (con["PRODUCT"].str.contains(r"(?:^|_)K(?:64|65|66)\b|^CPA_K(?:64|65|66)\b|^138G_K(?:64|65|66)\b", regex=True, na=False))
)

srv = (
    con.loc[mask, ["TIME_PERIOD", "OBS_VALUE"]]
    .groupby("TIME_PERIOD")["OBS_VALUE"]
    .sum()
    .sort_index()
    .div(wages_prod)
)

# ── 7 : indicateurs e simplifié / e étendu ────────────────────────────────────
layers_all = pd.concat(
    [ebe_ratio, divid, rent, int_rec, other_rent, int_pay, int_pay_snf, srv],
    axis=1
).fillna(0)

e_ext = layers_all.sum(axis=1).rename("e_ext")  # e** élargi

e_sim = (ebe_ratio).rename("e_simple")  # SNF complet

# ── 8 : visuels ───────────────────────────────────────────────────────────────
plt.figure(figsize=(8, 3))
e_sim.plot(color="tab:blue")
plt.title("e simplifié")
plt.grid(True)
plt.xlabel("Année")
plt.ylabel("e")
plt.savefig("e_simplifie.png", dpi=300, bbox_inches="tight")
# Export data for recreating the simplified exploitation rate plot
pd.DataFrame(e_sim.rename("e_simple")).to_csv("e_simplifie.csv")

plt.figure(figsize=(8, 3))
e_sim.plot(label="e simplifié", color="tab:blue")
e_ext.plot(label="e étendu e**", color="tab:orange")
plt.title("Taux d’exploitation : e vs e**")
plt.legend()
plt.grid(True)
plt.xlabel("Année")
plt.ylabel("e")
plt.savefig("e_vs_e_ext.png", dpi=300, bbox_inches="tight")
# Export data for e vs e** comparison
pd.concat([e_sim, e_ext], axis=1).to_csv("e_vs_e_ext.csv")

x = e_ext.index.astype(int)
baseline = ebe_ratio.reindex(e_ext.index, fill_value=0)
surplus_claims = (
    divid.reindex(e_ext.index, fill_value=0)
    + int_rec.reindex(e_ext.index, fill_value=0)
    + rent.reindex(e_ext.index, fill_value=0)
    + other_rent.reindex(e_ext.index, fill_value=0)
    + int_pay_snf.reindex(e_ext.index, fill_value=0)
)
salary_claims = (
    srv.reindex(e_ext.index, fill_value=0)
    + int_pay.reindex(e_ext.index, fill_value=0)
)
surplus_top = baseline + surplus_claims
salary_top = surplus_top + salary_claims

plt.figure(figsize=(10, 5))
plt.fill_between(
    x, 0, baseline,
    color="tab:blue",
    label="EBE productif (A‑J)"
)
plt.fill_between(
    x, baseline, surplus_top,
    color="tab:red",
    alpha=0.35,
    label="Revendications financières sur le surplus"
)
plt.fill_between(
    x, surplus_top, salary_top,
    color="tab:orange",
    alpha=0.35,
    label="Revendications financières sur le salaire"
)

plt.title("France – Taux d’exploitation étendu")
plt.xlabel("Année")
plt.ylabel("e")
plt.legend(loc="upper left")
plt.grid(True, axis="y", linestyle="-", alpha=0.8)
plt.tight_layout()
plt.savefig("e_ext_vs_baseline.png", dpi=300, bbox_inches="tight")
# Export data for extended rate vs baseline stacked plot
pd.DataFrame({
    "baseline": baseline,
    "rev_fin_surplus": surplus_claims,
    "rev_fin_salaire": salary_claims,
    "e_ext": e_ext
}).to_csv("e_ext_vs_baseline.csv")

plt.show()

def plot_camembert(year_target=2024, savefig=True):
    """
    Génère un camembert pour la répartition de la valeur ajoutée pour l'année donnée.
    Sauvegarde aussi une version binaire ("part travailleur" vs "part capitalistes").
    """
    # 9.1 Année de référence (prend year_target si dispo, sinon la dernière ≤ year_target)
    years_leq = [int(y) for y in e_ext.index.astype(int) if int(y) <= year_target]
    if not years_leq:
        raise RuntimeError(f"Aucune année ≤ {year_target} disponible dans e_ext.")
    year = max(years_leq)
    iy = str(year)

    # 9.2 Cotisations (employeur + salarié) / salaires productifs
    cot_emp_df = pivot(
        agg, PRICES=["V"], UNIT_MEASURE=["XDC"], REF_SECTOR=["S11"], STO=["D12"]
    )
    cot_emp = cot_emp_df.get("D12", zeros_like(wages_prod.index)).reindex(wages_prod.index, fill_value=0)

    cot_parts = pivot(
        agg, PRICES=["V"], UNIT_MEASURE=["XDC"], REF_SECTOR=["S14"],
        STO=["D613","D61","D611","D612","D614"]
    ).reindex(wages_prod.index, fill_value=0)

    if "D613" in cot_parts.columns:
        cot_sal = cot_parts["D613"]
    else:
        base = cot_parts.get("D61", zeros_like(wages_prod.index))
        cot_sal = base \
            - cot_parts.get("D611", 0) \
            - cot_parts.get("D612", 0) \
            - cot_parts.get("D614", 0)
        cot_sal = cot_sal.clip(lower=0)

    cot_tot_ratio = (cot_emp + cot_sal).div(wages_prod).fillna(0)

    # 9.3 Impôts des ménages (S14) / salaires productifs
    tax_df = pivot(
        agg, PRICES=["V"], UNIT_MEASURE=["XDC"], REF_SECTOR=["S14"], STO=["D5","D51","D59"]
    ).reindex(wages_prod.index, fill_value=0)
    taxes_ratio = (tax_df["D5"] if "D5" in tax_df.columns
                   else tax_df[[c for c in ["D51","D59"] if c in tax_df.columns]].sum(axis=1)).div(wages_prod).fillna(0)

    # 9.4 Salaire supernet (après impôts et cotisations)
    salaire_supernet = (1 - cot_tot_ratio - taxes_ratio).clip(lower=0)

    # 9.5 Composantes rouges
    e_simpl = float(e_sim.loc[iy])
    e_etu = float(e_ext.loc[iy])
    ponctions_fin = max(e_etu - e_simpl, 0.0)

    # 9.6 Composantes vertes
    part_supernet = float(salaire_supernet.loc[iy])
    part_cotis = float(cot_tot_ratio.loc[iy])
    part_impots = float(taxes_ratio.loc[iy])

    excès = (part_supernet + part_cotis + part_impots) - 1.0
    if excès > 1e-6:
        part_supernet = max(part_supernet - excès, 0.0)

    import matplotlib as mpl
    mpl.rcParams.update({
        "savefig.dpi": 300,
        "font.family": "DejaVu Sans",
        "font.size": 12,
        "axes.titlesize": 16,
        "hatch.linewidth": 2.0,
    })

    rouge = (0.82, 0.12, 0.14, 0.90)
    vert  = (0.10, 0.60, 0.15, 0.90)

    labels = [
        "Employeur",
        "Ponctions financières",
        "Salaire socialisé (cotisations)",
        "Services publics (≈ impôts ménages)",
        "Salaire supernet",
    ]
    values = [e_simpl, ponctions_fin, part_cotis, part_impots, part_supernet]
    colors = [rouge, rouge, vert, vert, vert]

    fig, ax = plt.subplots(figsize=(9, 8), facecolor="white")
    labels_with_pct = [f"{label}\n({value/sum(values)*100:.1f}%)" for label, value in zip(labels, values)]

    wedges, texts = ax.pie(
        values,
        labels=labels_with_pct,
        colors=colors,
        startangle=90,
        labeldistance=1.18,
        counterclock=False,
        wedgeprops=dict(linewidth=1.6, edgecolor="white"),
        textprops=dict(color="#111", fontsize=12),
    )

    wedges[1].set_hatch("/")
    wedges[2].set_hatch("/")
    wedges[3].set_hatch("..")

    ax.set_title(f"France — Répartition moyenne de la valeur du travail en {year}", fontsize=16, fontweight="bold")
    ax.axis("equal")
    plt.tight_layout()
    if savefig:
        plt.savefig(f"camembert_{year}.png", bbox_inches="tight", facecolor="white")
    # Export pie chart breakdown data
    pd.DataFrame({label: value for label, value in zip(labels, values)}, index=[0]).T.rename(columns={0: "value"}).to_csv(f"camembert_{year}.csv")
    plt.show()

    # Version binaire : "part travailleur" vs "part capitalistes"
    part_travailleur = part_supernet + part_cotis + part_impots
    part_capitalistes = e_etu
    # Ajustement pour que la somme fasse 1 (petites erreurs numériques possibles)
    total = part_travailleur + part_capitalistes
    if abs(total - 1.0) > 1e-6:
        part_travailleur = part_travailleur / total
        part_capitalistes = part_capitalistes / total

    fig2, ax2 = plt.subplots(figsize=(7, 7), facecolor="white")
    labels_bin = ["Part travailleur", "Part capitalistes"]
    values_bin = [part_travailleur, part_capitalistes]
    colors_bin = [vert, rouge]
    labels_bin_pct = [f"{label}\n({value/sum(values_bin)*100:.1f}%)" for label, value in zip(labels_bin, values_bin)]

    wedges2, texts2 = ax2.pie(
        values_bin,
        labels=labels_bin_pct,
        colors=colors_bin,
        startangle=00,
        labeldistance=1.18,
        counterclock=False,
        wedgeprops=dict(linewidth=1.6, edgecolor="white"),
        textprops=dict(color="#111", fontsize=14),
    )
    ax2.set_title(f"France — Répartition moyenne de la valeur du travail en {year}", fontsize=16, fontweight="bold")
    ax2.axis("equal")
    plt.tight_layout()
    if savefig:
        plt.savefig(f"camembert_binaire_{year}.png", bbox_inches="tight", facecolor="white")
    # Export binary pie chart data
    pd.DataFrame({label: value for label, value in zip(labels_bin, values_bin)}, index=[0]).T.rename(columns={0: "value"}).to_csv(f"camembert_binaire_{year}.csv")

def plot_repartition_evolution(savefig=True):
    """
    Génère un graphique en aires empilées montrant l'évolution de la répartition 
    de la valeur du travail depuis 1945.
    """
    # Préparation des données pour toutes les années disponibles
    years = e_ext.index.astype(int)
    
    # 1. Cotisations (employeur + salarié) / salaires productifs
    cot_emp_df = pivot(
        agg, PRICES=["V"], UNIT_MEASURE=["XDC"], REF_SECTOR=["S11"], STO=["D12"]
    )
    cot_emp = cot_emp_df.get("D12", zeros_like(wages_prod.index)).reindex(wages_prod.index, fill_value=0)

    cot_parts = pivot(
        agg, PRICES=["V"], UNIT_MEASURE=["XDC"], REF_SECTOR=["S14"],
        STO=["D613","D61","D611","D612","D614"]
    ).reindex(wages_prod.index, fill_value=0)

    if "D613" in cot_parts.columns:
        cot_sal = cot_parts["D613"]
    else:
        base = cot_parts.get("D61", zeros_like(wages_prod.index))
        cot_sal = base \
            - cot_parts.get("D611", 0) \
            - cot_parts.get("D612", 0) \
            - cot_parts.get("D614", 0)
        cot_sal = cot_sal.clip(lower=0)

    cot_tot_ratio = (cot_emp + cot_sal).div(wages_prod).fillna(0)

    # 2. Impôts des ménages (S14) / salaires productifs
    tax_df = pivot(
        agg, PRICES=["V"], UNIT_MEASURE=["XDC"], REF_SECTOR=["S14"], STO=["D5","D51","D59"]
    ).reindex(wages_prod.index, fill_value=0)
    taxes_ratio = (tax_df["D5"] if "D5" in tax_df.columns
                   else tax_df[[c for c in ["D51","D59"] if c in tax_df.columns]].sum(axis=1)).div(wages_prod).fillna(0)

    # 3. Salaire supernet (après impôts et cotisations)
    salaire_supernet = (1 - cot_tot_ratio - taxes_ratio).clip(lower=0)

    # 4. Composantes de l'exploitation
    e_simpl = e_sim.reindex(e_ext.index, fill_value=0)
    ponctions_fin = (e_ext - e_simpl).clip(lower=0)

    # 5. Composantes pour le graphique (en pourcentages)
    df_evol = pd.DataFrame({
        'Salaire supernet': salaire_supernet * 100,
        'Services publics (≈ impôts ménages)': taxes_ratio * 100,
        'Salaire socialisé (cotisations)': cot_tot_ratio * 100,
        'Ponctions financières': ponctions_fin * 100,
        'Employeur': e_simpl * 100
    }, index=e_ext.index)
    
    # Nettoyage pour éviter les valeurs négatives ou aberrantes
    df_evol = df_evol.fillna(0).clip(lower=0)
    
    # Ajustement pour que la somme fasse 100% (gestion des petites erreurs numériques)
    total = df_evol.sum(axis=1)
    for col in df_evol.columns:
        df_evol[col] = df_evol[col].div(total) * 100
    df_evol = df_evol.fillna(0)

    # Configuration des couleurs et styles
    import matplotlib as mpl
    mpl.rcParams.update({
        "savefig.dpi": 300,
        "font.family": "DejaVu Sans",
        "font.size": 12,
        "axes.titlesize": 16,
    })

    rouge = (0.82, 0.12, 0.14, 0.90)
    vert  = (0.10, 0.60, 0.15, 0.90)
    rouge_clair = (0.95, 0.45, 0.45, 0.70)
    vert_clair = (0.45, 0.85, 0.50, 0.70)
    vert_moyen = (0.25, 0.70, 0.30, 0.80)

    colors = [vert, vert_clair, vert_moyen, rouge_clair, rouge]
    
    # Création du graphique
    fig, ax = plt.subplots(figsize=(12, 8), facecolor="white")
    
    x = df_evol.index.astype(int)
    
    # Aires empilées
    ax.stackplot(x, 
                df_evol['Salaire supernet'],
                df_evol['Services publics (≈ impôts ménages)'], 
                df_evol['Salaire socialisé (cotisations)'],
                df_evol['Ponctions financières'],
                df_evol['Employeur'],
                labels=['Salaire supernet', 
                       'Services publics (≈ impôts ménages)',
                       'Salaire socialisé (cotisations)', 
                       'Ponctions financières', 
                       'Employeur'],
                colors=colors,
                alpha=0.85)

    # Configuration des axes et titre
    ax.set_title("France — Répartition moyenne de la valeur du travail depuis 1945", 
                fontsize=16, fontweight="bold", pad=20)
    ax.set_xlabel("Année", fontsize=14)
    ax.set_ylabel("Pourcentage (%)", fontsize=14)
    
    # Grille et légende
    ax.grid(True, axis="y", linestyle="-", alpha=0.3)
    ax.legend(loc="center left", bbox_to_anchor=(1, 0.5), fontsize=11)
    
    # Limites des axes
    ax.set_ylim(0, 100)
    ax.set_xlim(x.min(), x.max())
    
    # Format des étiquettes y en pourcentage
    ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda y, _: f'{y:.0f}%'))
    
    plt.tight_layout()
    
    if savefig:
        plt.savefig("repartition_valeur_travail_evolution.png", 
                   bbox_inches="tight", facecolor="white", dpi=300)
    # Export evolution area data
    df_evol.to_csv("repartition_valeur_travail_evolution.csv")
    plt.show()

def plot_repartition_lines(savefig=True):
    """
    Génère un graphique en lignes montrant l'évolution individuelle de chaque composante 
    de la répartition de la valeur du travail depuis 1945.
    """
    # Réutilisation du code de calcul de plot_repartition_evolution
    years = e_ext.index.astype(int)
    
    # 1. Cotisations (employeur + salarié) / salaires productifs
    cot_emp_df = pivot(
        agg, PRICES=["V"], UNIT_MEASURE=["XDC"], REF_SECTOR=["S11"], STO=["D12"]
    )
    cot_emp = cot_emp_df.get("D12", zeros_like(wages_prod.index)).reindex(wages_prod.index, fill_value=0)

    cot_parts = pivot(
        agg, PRICES=["V"], UNIT_MEASURE=["XDC"], REF_SECTOR=["S14"],
        STO=["D613","D61","D611","D612","D614"]
    ).reindex(wages_prod.index, fill_value=0)

    if "D613" in cot_parts.columns:
        cot_sal = cot_parts["D613"]
    else:
        base = cot_parts.get("D61", zeros_like(wages_prod.index))
        cot_sal = base \
            - cot_parts.get("D611", 0) \
            - cot_parts.get("D612", 0) \
            - cot_parts.get("D614", 0)
        cot_sal = cot_sal.clip(lower=0)

    cot_tot_ratio = (cot_emp + cot_sal).div(wages_prod).fillna(0)

    # 2. Impôts des ménages (S14) / salaires productifs
    tax_df = pivot(
        agg, PRICES=["V"], UNIT_MEASURE=["XDC"], REF_SECTOR=["S14"], STO=["D5","D51","D59"]
    ).reindex(wages_prod.index, fill_value=0)
    taxes_ratio = (tax_df["D5"] if "D5" in tax_df.columns
                   else tax_df[[c for c in ["D51","D59"] if c in tax_df.columns]].sum(axis=1)).div(wages_prod).fillna(0)

    # 3. Salaire supernet (après impôts et cotisations)
    salaire_supernet = (1 - cot_tot_ratio - taxes_ratio).clip(lower=0)

    # 4. Composantes de l'exploitation
    e_simpl = e_sim.reindex(e_ext.index, fill_value=0)
    ponctions_fin = (e_ext - e_simpl).clip(lower=0)

    # 5. Composantes pour le graphique (en pourcentages)
    df_evol = pd.DataFrame({
        'Salaire supernet': salaire_supernet * 100,
        'Services publics (≈ impôts ménages)': taxes_ratio * 100,
        'Salaire socialisé (cotisations)': cot_tot_ratio * 100,
        'Ponctions financières': ponctions_fin * 100,
        'Employeur': e_simpl * 100
    }, index=e_ext.index)
    
    # Nettoyage pour éviter les valeurs négatives ou aberrantes
    df_evol = df_evol.fillna(0).clip(lower=0)
    
    # Ajustement pour que la somme fasse 100% (gestion des petites erreurs numériques)
    total = df_evol.sum(axis=1)
    for col in df_evol.columns:
        df_evol[col] = df_evol[col].div(total) * 100
    df_evol = df_evol.fillna(0)

    # Configuration des couleurs et styles
    import matplotlib as mpl
    mpl.rcParams.update({
        "savefig.dpi": 300,
        "font.family": "DejaVu Sans",
        "font.size": 12,
        "axes.titlesize": 16,
    })

    rouge = (0.82, 0.12, 0.14, 0.90)
    vert  = (0.10, 0.60, 0.15, 0.90)
    rouge_clair = (0.95, 0.45, 0.45, 0.70)
    vert_clair = (0.45, 0.85, 0.50, 0.70)
    vert_moyen = (0.25, 0.70, 0.30, 0.80)

    colors = {
        'Salaire supernet': vert,
        'Services publics (≈ impôts ménages)': vert_clair,
        'Salaire socialisé (cotisations)': vert_moyen,
        'Ponctions financières': rouge_clair,
        'Employeur': rouge
    }
    
    # Styles de ligne pour différencier
    line_styles = {
        'Salaire supernet': '-',
        'Services publics (≈ impôts ménages)': '--',
        'Salaire socialisé (cotisations)': '-.',
        'Ponctions financières': ':',
        'Employeur': '-'
    }
    
    # Création du graphique
    fig, ax = plt.subplots(figsize=(12, 8), facecolor="white")
    
    x = df_evol.index.astype(int)
    
    # Tracé des lignes individuelles
    for col in df_evol.columns:
        ax.plot(x, df_evol[col], 
               color=colors[col], 
               linestyle=line_styles[col],
               linewidth=2.5,
               label=col,
               alpha=0.9)

    # Configuration des axes et titre
    ax.set_title("France — Évolution des composantes de la répartition de la valeur du travail", 
                fontsize=16, fontweight="bold", pad=20)
    ax.set_xlabel("Année", fontsize=14)
    ax.set_ylabel("Pourcentage (%)", fontsize=14)
    
    # Grille et légende
    ax.grid(True, linestyle="-", alpha=0.3)
    ax.legend(loc="center left", bbox_to_anchor=(1, 0.5), fontsize=11)
    
    # Limites des axes
    ax.set_ylim(0, max(df_evol.max()) * 1.05)
    ax.set_xlim(x.min(), x.max())
    
    # Format des étiquettes y en pourcentage
    ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda y, _: f'{y:.0f}%'))
    
    plt.tight_layout()
    
    if savefig:
        plt.savefig("repartition_valeur_travail_lignes.png", 
                   bbox_inches="tight", facecolor="white", dpi=300)
    # Export evolution lines data
    df_evol.to_csv("repartition_valeur_travail_lignes.csv")
    plt.show()

plot_camembert(2024)
plot_camembert(1960)
plot_repartition_evolution()
plot_repartition_lines()
