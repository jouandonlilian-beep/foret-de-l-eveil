"use strict";
// =====================================================================
//  FORÊT DE L'ÉVEIL — RPG inspiré du bot Discord (rpg/ de givbot)
// =====================================================================
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => Math.floor(rnd(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const chance = p => Math.random() * 100 < p;
function pickW(obj) { let t = 0; for (const k in obj) t += obj[k]; let r = Math.random() * t; for (const k in obj) { r -= obj[k]; if (r <= 0) return k; } return Object.keys(obj)[0]; }

// ---------------------------------------------------------------- DONNÉES (celles du bot givbot, dans data/*.json)
let D = null;
const sansInfo = o => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !k.startsWith("_")));
async function chargerDonnees() {
  const noms = ["config", "mobs", "objets", "recettes", "competences", "sorts", "villages", "zones", "classes", "armes", "pnj"];
  const res = await Promise.all(noms.map(n => fetch(`data/${n}.json`).then(r => { if (!r.ok) throw new Error(n); return r.json(); })));
  D = {}; noms.forEach((n, i) => D[n] = res[i]);
  D.mobs = sansInfo(D.mobs); D.objets = sansInfo(D.objets); D.competences = sansInfo(D.competences); D.sorts = sansInfo(D.sorts); D.classes = sansInfo(D.classes);
  D.villagesL = sansInfo(D.villages); D.regions = sansInfo(D.zones.zone1.regions);
  D.quetes = {};
  for (const v in D.villagesL) for (const q of D.villagesL[v].quetes || []) D.quetes[q.id] = { ...q, village: v, source: "village" };
  for (const q of D.pnj.quetes) D.quetes[q.id] = { ...q, source: "pnj" };
  D.habitants = {}; for (const v in D.pnj.pnj) for (const h of D.pnj.pnj[v]) D.habitants[h.id] = { ...h, village: v };
  D.couleursTranchant = D.armes.tranchant.couleurs;
}
const O = id => D.objets[id] || { nom: id, emoji: "❔", type: "materiau", vente: 0 };
const nomObj = id => { const { id: i, plus } = decoder(id); const o = O(i); return `${o.emoji || ""} ${o.nom}${plus ? " +" + plus : ""}`; };
const etoiles = r => r >= 7 ? "🔱" : "⭐".repeat(Math.max(1, r || 1));
const SLOTS = ["arme", "casque", "plastron", "jambieres", "bottes", "accessoire1", "accessoire2", "grimoire"];
const NOMS_SLOTS = { arme: "⚔️ Arme", casque: "⛑️ Casque", plastron: "🦺 Plastron", jambieres: "👖 Jambières", bottes: "🥾 Bottes", accessoire1: "💍 Accessoire 1", accessoire2: "💍 Accessoire 2", grimoire: "📖 Grimoire" };
function decoder(cle) { const m = String(cle).match(/^(.*)\+(\d+)$/); return m ? { id: m[1], plus: +m[2] } : { id: cle, plus: 0 }; }
const encoder = (id, plus) => plus ? `${id}+${plus}` : id;
const auj = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const jourMarche = () => { const d = new Date(Date.now() - (D.config.marche.heure_restock || 1) * 3600000); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function noelActif() { const N = D.config.noel; if (!N || !N.actif) return false; const a = auj(); return a >= N.debut && a < N.fin; }
function bonusEvent(type) { let m = 1; const now = Date.now(); for (const b of (D.config.noel?.bonus || [])) if (b.type === type && now >= Date.parse(b.debut) && now < Date.parse(b.fin)) m *= b.mult; return m; }

// ---------------------------------------------------------------- ÉTAT / SAUVEGARDE
let S = null;
const SAVE_KEY = "foret_eveil_save_v1";
function nouvelEtat(nom) {
  return { version: 3, nom, niv: 1, xp: 0, or: 30, pts: 0, base: { FOR: 0, VIT: 0, INT: 0, AGI: 0, END: 0 }, classe: null,
    equip: { arme: { id: "gourdin_bois", plus: 0 }, casque: null, plastron: null, jambieres: null, bottes: null, accessoire1: null, accessoire2: null, grimoire: null },
    inv: { petite_potion_soin: 3 }, sac: {}, sacOr: 0, sacNiv: 0, sacBonus: 0,
    map: "firstia", x: 15.5, y: 12.6, respawn: { map: "firstia", x: 15.5, y: 11.6 }, decouverts: ["firstia"],
    quetes: {}, quetesFaites: {}, tues: {}, killsZone: {}, killsRares: 0, bossVaincus: {}, cadeaux: 0, noelKills: 0, flocons: 0,
    titre: "", titres: [], pnj: { bloques: {}, enfuis: {} }, stats: { combats: 0, ko: 0 }, coffres: {}, sorts: [], grimoire: { sorts: [] },
    fleches: null, huile: null, tranchantUse: 0, marche: {}, avent: {}, bossMondial: 0, majVie: Date.now() };
}
function sauver(silencieux) { if (S && map && !enCombat) { S.x = P.x; S.y = P.y; } try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); if (!silencieux) toast("💾 Partie sauvegardée"); } catch (e) { if (!silencieux) toast("⚠️ Sauvegarde impossible ici"); } }
function charger() { try { const t = localStorage.getItem(SAVE_KEY); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
// Ancienne version du jeu (v1/v2) → nouveau système du bot
function migrer(old) {
  if (old.version >= 3) { const n = nouvelEtat(old.nom); for (const k in n) if (old[k] === undefined) old[k] = n[k]; return old; }
  const s = nouvelEtat(old.nom || "Héros");
  s.niv = Math.min(old.niv || 1, D.config.niveau_max); s.xp = 0; s.or = old.or || 0; s.pts = (s.niv - 1) * D.config.gain_par_niveau.points_stats;
  s.classe = s.niv >= D.config.paliers.classe ? (old.classe || null) : null;
  const conv = { petite_potion: "petite_potion_soin", bracelet_gobelin: null, couteau_vorpalin_casse: "couteau_vorpalin_casse" };
  s.inv = {}; let rembourse = 0;
  for (const [k, n] of Object.entries(old.inv || {})) { const id = k in conv ? conv[k] : k; if (id && D.objets[id]) s.inv[id] = (s.inv[id] || 0) + n; else rembourse += 15 * n; }
  s.or += rembourse;
  const type = { guerrier: "epee_bouclier", mage: "baton", archer: "arc", voleur: "dague", pretre: "masse" }[s.classe];
  const tiersArme = ["r1", "r2", "a1", "b1", "a2", "royal"], tiersArmure = ["armure_cuir_usee", "armure_cuir_usee", "plastron_ecailles", "plastron_loup", "cape_brume", "cape_brume"];
  if (type && old.arme >= 0) { const id = `${type}_${tiersArme[old.arme]}`; if (D.objets[id]) { if (D.objets[id].niveau <= s.niv) s.equip.arme = { id, plus: 0 }; else s.inv[id] = 1; } }
  if (old.armure >= 0) { const id = tiersArmure[old.armure]; if (D.objets[id].niveau <= s.niv) s.equip.plastron = { id, plus: 0 }; else s.inv[id] = 1; }
  s.titre = old.titre || ""; s.titres = old.titre ? [old.titre] : []; s.coffres = old.coffres || {}; s.tues = old.tues || {};
  s.stats = old.stats || s.stats; s.migre = true;
  const st0 = st0f(s); s.hp = st0.hpMax; s.mp = st0.mpMax;
  return s;
}

// ---------------------------------------------------------------- STATS JOUEUR (même calcul que le bot)
const xpPour = n => D.config.xp_formule.a * n * n + D.config.xp_formule.b * n;
const rang = n => { let r = D.config.rangs[0].nom; for (const x of D.config.rangs) if (n >= x.niveau) r = x.nom; return r; };
function bonusClasse(s) { const out = { FOR: 0, VIT: 0, INT: 0, AGI: 0, END: 0 }, c = s.classe && D.classes[s.classe]; if (!c || s.niv <= D.config.paliers.classe) return out; for (const [k, t] of Object.entries(c.bonus_tous || {})) out[k] += Math.floor((s.niv - D.config.paliers.classe) / t); return out; }
function st0f(s) {
  const C = D.config, bc = bonusClasse(s), pts = {};
  for (const k of ["FOR", "VIT", "INT", "AGI", "END"]) pts[k] = (s.base[k] || 0) + bc[k];
  const r = { hpMax: C.joueur_depart.hp + C.gain_par_niveau.hp * (s.niv - 1), mpMax: C.joueur_depart.mp + C.gain_par_niveau.mp * (s.niv - 1), atk: C.joueur_depart.atk, matk: C.joueur_depart.matk,
    def: 0, res: 0, crit: C.crit_base, esquive: 0, typeDegats: "contondant", attaqueMagique: false, poisonArme: null, saignementArme: null, soinsBonus: 0, blocage: 0, regen: 0, resistPoison: 0, trancheDestin: 0, pts, armeType: null, passif: {} };
  for (const sl of SLOTS) { const e = s.equip[sl]; if (e) for (const [k, v] of Object.entries(O(e.id).bonus || {})) pts[k] = (pts[k] || 0) + v; }
  r.hpMax += pts.VIT * C.stats.VIT.hp; r.mpMax += pts.INT * C.stats.INT.mp; r.atk += pts.FOR * C.stats.FOR.atk; r.matk += pts.INT * C.stats.INT.matk;
  r.def += pts.END * C.stats.END.def; r.res += Math.floor(pts.END / 2) * C.stats.END.res_par_2; r.crit += pts.AGI * C.stats.AGI.crit; r.esquive += pts.AGI * C.stats.AGI.esquive;
  for (const sl of SLOTS) {
    const e = s.equip[sl]; if (!e) continue; const o = O(e.id), plus = e.plus || 0, mag = (o.matk || 0) > (o.atk || 0);
    r.atk += (o.atk || 0) + (sl === "arme" && !mag ? plus : 0); r.matk += (o.matk || 0) + (sl === "arme" && mag ? plus : 0);
    r.def += (o.def || 0) + (sl !== "arme" ? plus : 0); r.res += o.res || 0; r.hpMax += o.hp || 0; r.mpMax += o.mp || 0;
    const ef = o.effets || {};
    if (sl === "arme") {
      r.typeDegats = o.type_degats || "contondant"; r.attaqueMagique = mag; r.armeType = o.arme_type || null;
      const T2 = D.armes.types[o.arme_type]; r.passif = (T2 && T2.passif) || {};
      if (ef.poison_chance) r.poisonArme = { chance: ef.poison_chance, degats: ef.poison, duree: ef.duree };
      if (ef.saignement_chance) r.saignementArme = { chance: ef.saignement_chance, degats: ef.saignement, duree: ef.duree };
      if (ef.atk_par_5_niveaux) r.atk += Math.floor(s.niv / 5) * ef.atk_par_5_niveaux;
      if (r.passif.int_vers_atk) r.atk += Math.floor(pts.INT * r.passif.int_vers_atk);
    }
    r.crit += ef.crit_bonus || 0; r.esquive += ef.esquive_bonus || 0; r.soinsBonus += ef.soins_bonus || 0; r.blocage += ef.blocage || 0; r.regen += ef.regen || 0; r.resistPoison += ef.resist_poison || 0; r.trancheDestin += ef.tranche_destin || 0;
  }
  r.crit += r.passif.crit_bonus || 0;
  const c = s.classe && D.classes[s.classe];
  if (c) { if (c.hp_pct) r.hpMax = Math.floor(r.hpMax * (1 + c.hp_pct / 100)); if (c.mp_pct) r.mpMax = Math.floor(r.mpMax * (1 + c.mp_pct / 100)); r.crit += c.crit_bonus || 0; if (c.agi_vers_atk) r.atk += Math.floor(pts.AGI * c.agi_vers_atk); }
  r.esquive = Math.min(C.esquive_max, r.esquive); r.initiative = 2 + Math.floor(pts.AGI / 5);
  for (const k of ["FOR", "VIT", "INT", "AGI", "END"]) r[k] = pts[k];
  return r;
}
const st = () => st0f(S);
function gainXP(n) {
  const msgs = []; if (S.niv >= D.config.niveau_max) return msgs;
  S.xp += Math.max(0, Math.floor(n));
  while (S.niv < D.config.niveau_max && S.xp >= xpPour(S.niv)) {
    S.xp -= xpPour(S.niv); S.niv++; S.pts += D.config.gain_par_niveau.points_stats;
    const s = st(); S.hp = s.hpMax; S.mp = s.mpMax; fete = S.niv;
    msgs.push(`⭐ Niveau ${S.niv} ! HP et MP au maximum. +${D.config.gain_par_niveau.points_stats} point de stats (☰ → Profil).`);
    const pal = D.config.paliers;
    if (S.niv === pal.classe) msgs.push("🎓 Tu peux choisir ta classe ! (☰ → Profil, ou parle à Aldric)");
    if (S.niv === pal.accessoire_1) msgs.push("💍 Emplacement Accessoire débloqué !"); if (S.niv === pal.accessoire_2) msgs.push("💍 2ème emplacement Accessoire débloqué !");
    for (const c of competencesArme(true)) if (c.niveauRequis === S.niv) msgs.push(`✨ Nouvelle compétence de ton arme : ${c.nom}`);
    if (rang(S.niv - 1) !== rang(S.niv)) msgs.push(`🏅 Nouveau rang : ${rang(S.niv)}`);
    son("lvl");
  }
  if (S.niv >= D.config.niveau_max) S.xp = 0;
  return msgs;
}
// Inventaire
const qte = id => S.inv[id] || 0;
function addItem(id, n = 1) { S.inv[id] = (S.inv[id] || 0) + n; }
function hasItems(rec) { for (const k in rec) if (qte(k) < rec[k]) return false; return true; }
function takeItems(rec) { for (const k in rec) { S.inv[k] -= rec[k]; if (S.inv[k] <= 0) delete S.inv[k]; } }
const recTxt = rec => Object.entries(rec || {}).map(([k, n]) => `${O(k).emoji} ${O(k).nom} ${qte(k)}/${n}`).join(" · ");
// Sac d'expédition : hors des villages, le butin va dans le sac (places limitées)
const enVillage = () => !!(map && (map.villageId || (map.interieur && MAPS[map.retour?.map]?.villageId) || villageIci()));
function villageIci() { if (!map) return null; if (map.interieur) return map.villageId || MAPS[map.retour?.map]?.villageId || null; if (map.villageId) return map.villageId; if (map.zonesVillage) for (const z of map.zonesVillage) if (P.x >= z.x0 && P.x <= z.x1 && P.y >= z.y0 && P.y <= z.y1) return z.id; return null; }
const placesSac = () => { const sa = D.config.sac_a_dos; return (S.sacNiv ? sa.niveaux[S.sacNiv - 1].places : sa.places_base) + (S.sacBonus || 0); };
const remplissageSac = () => Object.values(S.sac).reduce((a, b) => a + b, 0);
function ramasser(id, n = 1) { // retourne le nombre réellement ramassé
  if (villageIci()) { addItem(id, n); return n; }
  const libre = Math.max(0, placesSac() - remplissageSac()), k = Math.min(n, libre);
  if (k > 0) S.sac[id] = (S.sac[id] || 0) + k;
  if (k < n) toast("🎒 Sac plein ! Rentre dans un village pour le vider.");
  return k;
}
function viderSac(silencieux) {
  const n = remplissageSac(), or = S.sacOr || 0; if (!n && !or) return;
  const cadeaux = S.sac.cadeau_perdu || 0; delete S.sac.cadeau_perdu;
  for (const [k, v] of Object.entries(S.sac)) addItem(k, v); S.sac = {}; S.or += or; S.sacOr = 0;
  if (!silencieux) toast(`🎒 Tu ranges ton sac : ${n} objet(s)${or ? " et " + or + " or" : ""} mis à l'abri.`);
  for (let i = 0; i < cadeaux; i++) setTimeout(() => ouvrirCadeau(true), 1200 * (i + 1));
  majHUD(); sauver(true);
}
// Équipement
function verifierEquip(id) {
  const o = O(id); if (o.type !== "equipement") return "Cet objet ne s'équipe pas.";
  if (o.indisponible) return "Pas encore disponible.";
  if (S.niv < (o.niveau || 1)) return `Il faut être niveau ${o.niveau}.`;
  const cl = o.classes || ["toutes"]; if (!cl.includes("toutes") && (!S.classe || !cl.includes(S.classe))) return `Réservé à : ${cl.map(c => D.classes[c]?.nom || c).join(", ")}.`;
  if (o.slot === "accessoire" && S.niv < D.config.paliers.accessoire_1) return `Accessoires à partir du niveau ${D.config.paliers.accessoire_1}.`;
  if (o.slot === "grimoire" && S.classe !== "mage") return "Réservé au Mage.";
  return null;
}
function equiper(cle) {
  const { id, plus } = decoder(cle), err = verifierEquip(id); if (err) return toast("❌ " + err);
  const o = O(id); let sl = o.slot;
  if (sl === "accessoire") sl = !S.equip.accessoire1 ? "accessoire1" : (S.niv >= D.config.paliers.accessoire_2 && !S.equip.accessoire2 ? "accessoire2" : "accessoire1");
  takeItems({ [cle]: 1 }); if (S.equip[sl]) addItem(encoder(S.equip[sl].id, S.equip[sl].plus));
  S.equip[sl] = { id, plus }; if (sl === "arme") S.tranchantUse = 0;
  son("pick"); toast(`Équipé : ${nomObj(cle)}`); limiterVie(); sauver(true);
}
function desequiper(sl) { const e = S.equip[sl]; if (!e) return; addItem(encoder(e.id, e.plus)); S.equip[sl] = null; limiterVie(); sauver(true); }
function limiterVie() { const s = st(); S.hp = Math.min(S.hp, s.hpMax); S.mp = Math.min(S.mp, s.mpMax); majHUD(); }
// Compétences de l'arme + sorts du grimoire
function competencesArme(toutes) {
  const e = S.equip.arme, o = e && O(e.id), out = [];
  for (const c of o?.competences || []) { const def = D.competences[c.id]; if (!def || (c.classes && !c.classes.includes(S.classe))) continue; const ok = S.niv >= (c.niveau || 1); if (ok || toutes) out.push({ id: c.id, ...def, niveauRequis: c.niveau || 1, debloquee: ok }); }
  return out;
}
const capaciteGrimoire = () => (S.equip.grimoire && O(S.equip.grimoire.id).emplacements) || 0;
function sortsGrimoire(combat = true) { const out = []; for (const id of (S.grimoire.sorts || []).slice(0, capaciteGrimoire())) { const d = id && D.sorts[id]; if (!d || (combat && d.combat === false) || S.niv < (d.niveau || 1)) continue; out.push({ id, ...d, recharge: d.recharge || 0, sort: true }); } return out; }
const actionsSpeciales = () => [...competencesArme(false), ...sortsGrimoire(true)];
// Tranchant de l'arme (style Monster Hunter)
function tranchantInfo() {
  const e = S.equip.arme, o = e && O(e.id); if (!o || !o.tranchant || !D.armes.types[o.arme_type]?.tranchant) return null;
  const pts = o.tranchant, total = pts.reduce((a, b) => a + b, 0); let reste = total - (S.tranchantUse || 0), idx = 0;
  for (let i = pts.length - 1; i >= 0; i--) { if (reste <= 0) break; if (pts[i] > 0) { idx = i; break; } }
  let r = total - (S.tranchantUse || 0); idx = 0; let acc = 0; for (let i = 0; i < pts.length; i++) { acc += pts[i]; if (acc >= r && r > 0) { idx = i; break; } } if (r <= 0) idx = 0;
  const col = D.couleursTranchant[idx]; return { couleur: col, total, reste: Math.max(0, r), mult: r <= 0 ? D.couleursTranchant[0].mult : col.mult };
}
// ---------------------------------------------------------------- SONS ET MUSIQUE (WebAudio, tout est généré par le jeu)
let AC = null;
const PREFS = (() => { try { return { musique: true, sons: true, volMus: .8, ...JSON.parse(localStorage.getItem("foret_eveil_prefs") || "{}") }; } catch (e) { return { musique: true, sons: true, volMus: .8 }; } })();
function sauverPrefs() { try { localStorage.setItem("foret_eveil_prefs", JSON.stringify(PREFS)); } catch (e) { } }
const BRUITS = { swing: { d: .14, dec: 1.5, type: "bandpass", f0: 900, f1: 2600, q: 1.2, vol: .22 }, roulade: { d: .22, dec: 1, type: "lowpass", f0: 1400, f1: 300, vol: .2 }, boum: { d: .45, dec: 2, type: "lowpass", f0: 600, f1: 60, vol: .5, ton: 110 }, tir: { d: .12, dec: 2.5, type: "highpass", f0: 1800, f1: 4000, vol: .14, ton: 420 } };
function son(t) {
  if (!PREFS.sons) return;
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (BRUITS[t]) { const B = BRUITS[t];
      if (!B.buf) { const n = Math.floor(AC.sampleRate * B.d), dt = (B.buf = AC.createBuffer(1, n, AC.sampleRate)).getChannelData(0); for (let i = 0; i < n; i++) dt[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, B.dec); }
      const buf = B.buf, src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), t0 = AC.currentTime; src.buffer = buf; f.type = B.type; f.frequency.setValueAtTime(B.f0, t0); f.frequency.exponentialRampToValueAtTime(B.f1, t0 + B.d); f.Q.value = B.q || 1; g.gain.value = B.vol; src.connect(f).connect(g).connect(AC.destination); src.start(); if (B.ton) { const o = AC.createOscillator(), g2 = AC.createGain(); o.frequency.setValueAtTime(B.ton, t0); o.frequency.exponentialRampToValueAtTime(B.ton / 3, t0 + B.d); g2.gain.setValueAtTime(B.vol * .8, t0); g2.gain.exponentialRampToValueAtTime(.001, t0 + B.d); o.connect(g2).connect(AC.destination); o.start(); o.stop(t0 + B.d); } return; }
    const seq = { hit: [[220, .05], [140, .07]], crit: [[440, .05], [660, .08]], hurt: [[120, .1]], lvl: [[523, .1], [659, .1], [784, .18]], win: [[392, .1], [523, .1], [659, .2]], step: [[0, 0]], pick: [[660, .06], [880, .08]], ko: [[200, .2], [120, .35]], coin: [[988, .05], [1319, .1]], porte: [[150, .06], [110, .08]], coffre: [[523, .08], [659, .08], [784, .08], [1047, .2]], alerte: [[880, .05], [1175, .07]], cot: [[1400, .03], [1100, .03]], magie: [[660, .06], [990, .06], [1320, .08]], soin: [[523, .08], [784, .12]], nuit: [[392, .2], [330, .3]] }[t];
    if (!seq) return; let tt = AC.currentTime;
    for (const [f, d] of seq) { if (!f) continue; const o = AC.createOscillator(), g = AC.createGain(); o.type = t === "magie" || t === "soin" || t === "coffre" ? "triangle" : "square"; o.frequency.value = f; g.gain.setValueAtTime(.05, tt); g.gain.exponentialRampToValueAtTime(.001, tt + d); o.connect(g).connect(AC.destination); o.start(tt); o.stop(tt + d); tt += d; }
  } catch (e) { }
}

// --- Musique : petites compositions générées (accords, arpèges, mélodie, basse, percussions)
const GAMMES = { maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10], dor: [0, 2, 3, 5, 7, 9, 10], lyd: [0, 2, 4, 6, 7, 9, 11], hmin: [0, 2, 3, 5, 7, 8, 11] };
const PISTES = {
  village: { bpm: 88, temps: 4, root: 53, gamme: "maj", prog: [0, 5, 3, 4, 0, 5, 1, 4], seed: 1, pad: { vol: .028, oct: 1, cut: 1300 }, basse: { pas: [0, 8], vol: .085, oct: -1 }, arp: { inst: "harpe", tous: 2, motif: [0, 1, 2, 3, 2, 1, 2, 1], oct: 1, vol: .04 }, mel: { inst: "flute", dens: .5, oct: 2, vol: .045 } },
  plaines: { bpm: 104, temps: 4, root: 50, gamme: "maj", prog: [0, 3, 4, 0, 5, 3, 1, 4], seed: 2, pad: { vol: .022, oct: 1, cut: 1500 }, basse: { pas: [0, 6, 8, 14], vol: .075, oct: -1 }, arp: { inst: "luth", tous: 2, motif: [0, 1, 2, 1, 3, 1, 2, 1], oct: 1, vol: .03 }, mel: { inst: "flute", dens: .6, oct: 2, vol: .045 }, batt: { hat: [2, 6, 10, 14], vol: .012 } },
  nuit: { bpm: 62, temps: 4, root: 48, gamme: "lyd", prog: [0, 1, 5, 4], seed: 3, pad: { vol: .03, oct: 1, cut: 800 }, basse: { pas: [0], vol: .05, oct: -1, long: true }, arp: { inst: "cloche", tous: 2, motif: [0, 1, 2, 3, -1, 2, -1, 1], oct: 2, vol: .026 }, mel: { inst: "flute", dens: .25, oct: 2, vol: .032 } },
  foret: { bpm: 70, temps: 4, root: 45, gamme: "dor", prog: [0, 0, 3, 3, 6, 6, 4, 0], seed: 4, pad: { vol: .034, oct: 1, cut: 700 }, basse: { pas: [0], vol: .06, oct: 0, long: true }, cloche: { p: .5, oct: 3, vol: .022 }, mel: { inst: "flute", dens: .32, oct: 2, vol: .04 } },
  coeur: { bpm: 64, temps: 4, root: 40, gamme: "min", prog: [0, 5, 3, 4], seed: 5, pad: { vol: .038, oct: 1, cut: 600 }, basse: { pas: [0], vol: .08, oct: 0, long: true }, cloche: { p: .35, oct: 3, vol: .02 }, mel: { inst: "flute", dens: .2, oct: 2, vol: .034 }, batt: { tom: [0, 3], vol: .07 } },
  maison: { bpm: 76, temps: 4, root: 55, gamme: "maj", prog: [0, 3, 0, 4, 5, 3, 4, 0], seed: 6, pad: { vol: .03, oct: 0, cut: 1100 }, arp: { inst: "harpe", tous: 2, motif: [0, 1, 2, 1], oct: 1, vol: .05 }, mel: { inst: "flute", dens: .3, oct: 2, vol: .042 } },
  taverne: { bpm: 138, temps: 3, root: 55, gamme: "maj", prog: [0, 0, 3, 4, 0, 3, 4, 0], seed: 7, basse: { pas: [0], vol: .12, oct: -1 }, accords: { inst: "luth", pas: [4, 8], vol: .032, oct: 1 }, mel: { inst: "violon", dens: .72, oct: 2, vol: .05 }, batt: { hat: [4, 8], vol: .028 } },
  sanctuaire: { bpm: 58, temps: 4, root: 50, gamme: "lyd", prog: [0, 1, 0, 1, 5, 1, 0, 0], seed: 8, pad: { vol: .032, oct: 1, cut: 1600 }, arp: { inst: "cloche", tous: 2, motif: [0, 2, 1, 3, 2, 1, -1, -1], oct: 2, vol: .024 } },
  combat: { bpm: 150, temps: 4, root: 45, gamme: "min", prog: [0, 0, 5, 6, 0, 0, 5, 4], seed: 9, basse: { pas: [0, 2, 4, 6, 8, 10, 12, 14], vol: .06, oct: 0, alt: true }, batt: { kick: [0, 8], caisse: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], vol: .045 }, accords: { inst: "cuivre", pas: [0, 3, 6, 10], vol: .018, oct: 1 }, mel: { inst: "lead", dens: .55, oct: 2, vol: .026 } },
  boss: { bpm: 160, temps: 4, root: 38, gamme: "hmin", prog: [0, 0, 5, 4, 0, 0, 3, 4], seed: 10, pad: { vol: .026, oct: 1, cut: 900 }, basse: { pas: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], vol: .05, oct: 0 }, batt: { kick: [0, 6, 8, 14], caisse: [4, 12], hat: [2, 6, 10, 14], vol: .055 }, accords: { inst: "cuivre", pas: [0, 8], vol: .022, oct: 1 }, mel: { inst: "lead", dens: .6, oct: 2, vol: .026 } },
};
const M = { out: null, rev: null, bruit: null, piste: null, nom: undefined, vieilles: [] };
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function initAudio() {
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === "suspended") AC.resume();
    if (M.out) return;
    const comp = AC.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.connect(AC.destination);
    M.out = AC.createGain(); M.out.gain.value = PREFS.musique ? PREFS.volMus : 0; M.out.connect(comp);
    // réverbération (salle) générée
    const len = AC.sampleRate * 2.6, ir = AC.createBuffer(2, len, AC.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    M.rev = AC.createConvolver(); M.rev.buffer = ir; const rg = AC.createGain(); rg.gain.value = .9; M.rev.connect(rg).connect(M.out);
    M.bruit = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const nd = M.bruit.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    setInterval(planifier, 60);
  } catch (e) { }
}
function volumeMusique() { if (M.out) M.out.gain.setTargetAtTime(PREFS.musique ? PREFS.volMus : 0, AC.currentTime, .2); }
function musique(nom) {
  if (!M.out || nom === M.nom) return; M.nom = nom; const now = AC.currentTime;
  if (M.piste) { const p = M.piste; p.gain.gain.setTargetAtTime(0, now, .5); p.send.gain.setTargetAtTime(0, now, .5); p.fin = now + 2.5; M.vieilles.push(p); M.piste = null; }
  if (!nom) return;
  const def = PISTES[nom], g = AC.createGain(), send = AC.createGain();
  g.gain.setValueAtTime(0, now); g.gain.setTargetAtTime(1, now + .4, .6); send.gain.setValueAtTime(0, now); send.gain.setTargetAtTime(.35, now + .4, .6);
  g.connect(M.out); send.connect(M.rev);
  M.piste = { def, gain: g, send, t: now + .5, pas: 0, mel: [], der: 7 };
}
function planifier() {
  if (!AC || AC.state !== "running") return;
  const now = AC.currentTime;
  M.vieilles = M.vieilles.filter(p => { if (now > p.fin) { p.gain.disconnect(); p.send.disconnect(); return false; } return true; });
  const p = M.piste; if (!p) return;
  const dt = 60 / p.def.bpm / 4;
  if (p.t < now - .5) p.t = now + .05; // l'app était en pause : on repart
  while (p.t < now + .3) { jouerPas(p, p.pas, p.t, dt); p.t += dt; p.pas++; }
}
function hauteur(d, deg, oct) { const g = GAMMES[d.gamme], o = Math.floor(deg / 7); return d.root + 12 * (oct + o) + g[((deg % 7) + 7) % 7]; }
function jouerPas(p, pas, t, dt) {
  const d = p.def, spb = d.temps * 4, s = pas % spb, mes = Math.floor(pas / spb), deg = d.prog[mes % d.prog.length], acc = [deg, deg + 2, deg + 4, deg + 7];
  const dureeMes = spb * dt;
  if (d.pad && s === 0) for (const k of acc.slice(0, 3)) note("pad", hauteur(d, k, d.pad.oct), t, dureeMes * .98, d.pad.vol, p);
  if (d.basse && d.basse.pas.includes(s)) { const alt = d.basse.alt && (s / 2) % 2 === 1 ? 12 : 0; note("basse", hauteur(d, deg, d.basse.oct) + alt, t, d.basse.long ? dureeMes * .95 : dt * 1.8, d.basse.vol, p); }
  if (d.arp && s % d.arp.tous === 0) { const i = d.arp.motif[(s / d.arp.tous) % d.arp.motif.length]; if (i >= 0) note(d.arp.inst, hauteur(d, acc[i], d.arp.oct), t, dt * d.arp.tous, d.arp.vol, p); }
  if (d.accords && d.accords.pas.includes(s)) for (const k of acc.slice(0, 3)) note(d.accords.inst, hauteur(d, k, d.accords.oct), t, dt * 2, d.accords.vol, p);
  if (d.cloche && s % 8 === 0 && Math.random() < d.cloche.p) note("cloche", hauteur(d, acc[rint(0, 3)], d.cloche.oct), t, 2, d.cloche.vol, p);
  if (d.batt) for (const k of ["kick", "caisse", "hat", "tom"]) if (d.batt[k] && d.batt[k].includes(s)) batt(k, t, d.batt.vol * (k === "hat" ? .5 : 1), p);
  if (d.mel) {
    if (s === 0) p.mel = melodie(p, mes, deg, spb);
    for (const n of p.mel) if (n.s === s) note(d.mel.inst, hauteur(d, n.deg, d.mel.oct - 1), t, n.l * dt * .92, d.mel.vol * (n.s % 4 === 0 ? 1 : .85), p);
  }
}
// Mélodie d'une mesure : notes de l'accord sur les temps forts, petits pas dans la gamme entre les deux.
// Les 8 mesures se répètent deux fois, puis une variante arrive.
function melodie(p, mes, deg, spb) {
  const d = p.def, m = d.mel, nb = d.prog.length, boucle = Math.floor(mes / nb), r = rng(d.seed * 977 + (mes % nb) * 131 + (Math.floor(boucle / 2) % 2) * 7919);
  const slots = spb / 2, notes = []; let x = p.der;
  const lo = 2, hi = 11, finPhrase = mes % nb === nb - 1;
  for (let i = 0; i < slots; i++) {
    const fort = i % 2 === 0;
    if (i > 0 && r() > m.dens * (fort ? 1.15 : .8)) continue;
    if (fort) { const c = [deg, deg + 2, deg + 4, deg + 7, deg + 9, deg + 11].filter(v => v >= lo && v <= hi); c.sort((a, b) => Math.abs(a - x) - Math.abs(b - x)); x = c[r() < .7 ? 0 : Math.min(1, c.length - 1)] ?? x; }
    else x = clamp(x + (r() < .5 ? 1 : -1) * (r() < .8 ? 1 : 2), lo, hi);
    if (finPhrase && i >= slots - 2) { x = deg + 7 <= hi ? deg + 7 : deg; }
    notes.push({ s: i * 2, deg: x });
  }
  for (let k = 0; k < notes.length; k++) notes[k].l = Math.min(6, ((notes[k + 1]?.s ?? spb) - notes[k].s));
  p.der = x; return notes;
}
function note(inst, midi, t, dur, vol, p) {
  const ac = AC, f = mtof(midi), g = ac.createGain(); g.connect(p.gain); g.connect(p.send);
  const osc = (type, fr, det = 0) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = fr; o.detune.value = det; return o; };
  const lp = (fr, q = .5) => { const b = ac.createBiquadFilter(); b.type = "lowpass"; b.frequency.value = fr; b.Q.value = q; return b; };
  const run = (os, fin) => { for (const o of os) { o.start(t); o.stop(fin); } };
  switch (inst) {
    case "pad": { const f1 = lp(p.def.pad?.cut || 1100); const a = osc("sawtooth", f, -8), b = osc("sawtooth", f, 8), c = osc("triangle", f / 2); a.connect(f1); b.connect(f1); c.connect(f1); f1.connect(g);
      const at = Math.min(.9, dur * .4); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + at); g.gain.setValueAtTime(vol, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 1.2); run([a, b, c], t + dur + 1.3); break; }
    case "harpe": { const a = osc("triangle", f), b = osc("sine", f * 2), gb = ac.createGain(); gb.gain.value = .3; a.connect(g); b.connect(gb).connect(g); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0004, t + 1.5); run([a, b], t + 1.6); break; }
    case "luth": { const a = osc("sawtooth", f), fl = ac.createBiquadFilter(); fl.type = "lowpass"; fl.Q.value = 2; fl.frequency.setValueAtTime(2600, t); fl.frequency.exponentialRampToValueAtTime(380, t + .25); a.connect(fl).connect(g); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0004, t + .55); run([a], t + .6); break; }
    case "cloche": { const a = osc("sine", f), b = osc("sine", f * 2.76), gb = ac.createGain(); gb.gain.setValueAtTime(.35, t); gb.gain.exponentialRampToValueAtTime(.001, t + .7); a.connect(g); b.connect(gb).connect(g); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0003, t + 2.8); run([a, b], t + 2.9); break; }
    case "flute": case "violon": case "lead": {
      const a = osc(inst === "flute" ? "sine" : inst === "violon" ? "sawtooth" : "square", f), b = osc("triangle", f, 4), gb = ac.createGain(); gb.gain.value = .3;
      const vib = osc("sine", inst === "violon" ? 6 : 5.2), vg = ac.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * (inst === "flute" ? .006 : .008), t + Math.min(.35, dur)); vib.connect(vg); vg.connect(a.frequency); vg.connect(b.frequency);
      const fl = lp(inst === "flute" ? 4000 : inst === "violon" ? 1900 : 1500, 1); a.connect(fl); b.connect(gb).connect(fl); fl.connect(g);
      const at = inst === "violon" ? .05 : .04; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + at); g.gain.setValueAtTime(vol * .8, t + Math.max(at, dur - .04)); g.gain.linearRampToValueAtTime(0, t + dur + .1); run([a, b, vib], t + dur + .15); break; }
    case "cuivre": { const a = osc("sawtooth", f, -6), b = osc("sawtooth", f, 6), fl = ac.createBiquadFilter(); fl.type = "lowpass"; fl.Q.value = 1.5; fl.frequency.setValueAtTime(300, t); fl.frequency.linearRampToValueAtTime(2200, t + .05); fl.frequency.exponentialRampToValueAtTime(700, t + dur); a.connect(fl); b.connect(fl); fl.connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur + .08); run([a, b], t + dur + .1); break; }
    case "basse": { const a = osc("triangle", f), b = osc("sine", f), fl = lp(900); a.connect(fl); b.connect(fl); fl.connect(g); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(vol * .45, t + Math.min(dur, .4)); g.gain.setValueAtTime(vol * .45, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .08); run([a, b], t + dur + .1); break; }
  }
}
function batt(k, t, vol, p) {
  const ac = AC, g = ac.createGain(); g.connect(p.gain); if (k !== "kick") g.connect(p.send);
  if (k === "kick" || k === "tom") { const o = ac.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(k === "kick" ? 140 : 95, t); o.frequency.exponentialRampToValueAtTime(k === "kick" ? 42 : 58, t + (k === "kick" ? .16 : .35)); o.connect(g); g.gain.setValueAtTime(vol * (k === "kick" ? 2.4 : 1.8), t); g.gain.exponentialRampToValueAtTime(.001, t + (k === "kick" ? .28 : .5)); o.start(t); o.stop(t + .55); return; }
  const n = ac.createBufferSource(); n.buffer = M.bruit; const f = ac.createBiquadFilter(); f.type = k === "hat" ? "highpass" : "bandpass"; f.frequency.value = k === "hat" ? 7500 : 1700; f.Q.value = k === "hat" ? .7 : .9;
  n.connect(f).connect(g); const d = k === "hat" ? .045 : .16; g.gain.setValueAtTime(vol * (k === "caisse" ? 1.6 : 1), t); g.gain.exponentialRampToValueAtTime(.001, t + d); n.start(t, Math.random() * .5); n.stop(t + d + .02);
}
// Petites fanfares (victoire, niveau, K.O.)
function fanfare(type) {
  if (!M.out || !PREFS.musique) return; const p = { gain: M.out, send: M.rev, def: {} }, t = AC.currentTime + .05, b = 60 / 150;
  const seqs = { victoire: [[67, 0, .5], [72, .5, .5], [76, 1, .5], [79, 1.5, 1.5], [72, 1.5, 1.5], [76, 1.5, 1.5]], niveau: [[72, 0, .25], [76, .25, .25], [79, .5, .25], [84, .75, 1.6], [79, .75, 1.6]], ko: [[64, 0, .8], [62, .8, .8], [59, 1.6, .8], [55, 2.4, 2]], coffre: [[79, 0, .25], [84, .25, .25], [88, .5, .25], [91, .75, 1]] };
  for (const [m, d, l] of seqs[type] || []) { note(type === "ko" ? "flute" : "cuivre", m, t + d * b, l * b, .05, p); note("harpe", m + 12, t + d * b, l * b, .03, p); }
}
let musiqueT = 0;
function pisteVoulue() {
  if (!S || !map) return null;
  if (P.etat === "ko") return null; if (enCombatAction()) return mobs.some(m => m.s?.boss && m.aggro && m.hp > 0) ? "boss" : "combat";
  if (map.interieur) return /taverne|auberge/.test(map.id) ? "taverne" : map.id.startsWith("sanctuaire") ? "sanctuaire" : "maison";
  if (map.id === "bois") return villageIci() ? (nuit() > .6 ? "nuit" : "foret") : "foret"; if (map.id === "coeur" || map.id === "oublie") return "coeur";
  if (nuit() > .6) return "nuit";
  return map.villageId || villageIci() ? "village" : "plaines";
}

// ---------------------------------------------------------------- CARTES
// Tuiles
const T = { HERBE: 0, HAUTE: 1, ARBRE: 2, EAU: 3, CHEMIN: 4, PONT: 5, MUR: 6, TOIT: 7, PORTE: 8, FLEUR: 9, ROCHER: 10, BARRIERE: 11, FONTAINE: 12, SOMBRE: 13, SABLE: 14, CHAMP: 15, TENTE: 16, FEU: 17, ARBRE2: 18, TABLEAU: 19, PARQUET: 20, DALLE: 21, MURINT: 22, SORTIE: 23, PAVE: 24, DALLE2: 25 };
const SOLIDE = new Set([T.ARBRE, T.EAU, T.MUR, T.TOIT, T.PORTE, T.ROCHER, T.BARRIERE, T.FONTAINE, T.TENTE, T.FEU, T.ARBRE2, T.TABLEAU, T.MURINT]);

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function noise2(seed) { // bruit de valeur lissé
  const r = rng(seed), G = 64, g = []; for (let i = 0; i < G * G; i++) g.push(r());
  const at = (x, y) => g[((y % G + G) % G) * G + ((x % G + G) % G)];
  return (x, y, sc) => { x /= sc; y /= sc; const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; };
}
function newGrid(w, h, v) { const g = []; for (let y = 0; y < h; y++) g.push(new Array(w).fill(v)); return g; }
function fill(m, x, y, w, h, t) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (m.g[j] && m.g[j][i] !== undefined) m.g[j][i] = t; }
function path(m, x1, y1, x2, y2, t = T.CHEMIN) { // chemin en L, 2 de large
  const sx = Math.sign(x2 - x1) || 1, sy = Math.sign(y2 - y1) || 1;
  for (let x = x1; x !== x2 + sx; x += sx) fill(m, x, y1, 1, 2, t);
  for (let y = y1; y !== y2 + sy; y += sy) fill(m, x2, y, 2, 1, t);
}
function bordure(m, t) { for (let x = 0; x < m.w; x++) { m.g[0][x] = t; m.g[m.h - 1][x] = t; } for (let y = 0; y < m.h; y++) { m.g[y][0] = t; m.g[y][m.w - 1] = t; } }
function ouvrir(m, ex) { // ouverture dans la bordure pour une sortie
  for (let i = ex.a; i <= ex.b; i++) {
    if (ex.side === "e") { m.g[i][m.w - 1] = T.CHEMIN; m.g[i][m.w - 2] = T.CHEMIN; }
    if (ex.side === "w") { m.g[i][0] = T.CHEMIN; m.g[i][1] = T.CHEMIN; }
    if (ex.side === "n") { m.g[0][i] = T.CHEMIN; m.g[1][i] = T.CHEMIN; }
    if (ex.side === "s") { m.g[m.h - 1][i] = T.CHEMIN; m.g[m.h - 2][i] = T.CHEMIN; }
  }
}
function nature(m, seed, densite, haute, fleurs, arbre = T.ARBRE) {
  const n1 = noise2(seed), n2 = noise2(seed + 7), r = rng(seed + 3);
  for (let y = 1; y < m.h - 1; y++) for (let x = 1; x < m.w - 1; x++) {
    const v = n1(x, y, 5), w = n2(x, y, 4);
    if (v > 1 - densite) m.g[y][x] = r() < .5 ? arbre : T.ARBRE;
    else if (w > 1 - haute) m.g[y][x] = T.HAUTE;
    else if (r() < fleurs) m.g[y][x] = T.FLEUR;
    else if (r() < .012) m.g[y][x] = T.ROCHER;
  }
}
const K = (x, y) => y * 1000 + x;
function vider(m, x, y, w, h, t = m.sol) { for (let j = Math.max(1, y); j < Math.min(m.h - 1, y + h); j++) for (let i = Math.max(1, x); i < Math.min(m.w - 1, x + w); i++) m.g[j][i] = t; }
function bloquer(m, x, y, w = 1, h = 1) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) m.bloc.add(K(i, j)); }

// Décors : emprise au sol (w, h) en cases. libre = on peut marcher dessus, sol = dessiné sous les personnages,
// lum = rayon de lumière (en cases), nuit = allumé seulement la nuit, act = on peut interagir (bouton A)
const DECO = {
  tapis: { w: 3, h: 2, sol: true, libre: true }, comptoir: { w: 4, h: 1 }, enclume: { w: 1, h: 1 }, fourneau: { w: 2, h: 2, lum: 3.4 },
  etagere: { w: 2, h: 1 }, biblio: { w: 2, h: 1 }, lit: { w: 1, h: 2 }, table: { w: 2, h: 1 }, chaise: { w: 1, h: 1, libre: true },
  tonneau: { w: 1, h: 1 }, caisse: { w: 1, h: 1 }, cheminee: { w: 2, h: 1, lum: 3.2 }, plante: { w: 1, h: 1 }, chaudron: { w: 1, h: 1, lum: 1.4 },
  armes: { w: 3, h: 1, libre: true }, vitrail: { w: 1, h: 1, libre: true, lum: 1.8 }, autel: { w: 3, h: 1, lum: 3.6 }, banc: { w: 2, h: 1 },
  coffre: { w: 1, h: 1, act: true }, bougie: { w: 1, h: 1, libre: true, lum: 1.6 },
  lampadaire: { w: 1, h: 1, lum: 3.8, nuit: true }, lanterne: { w: 1, h: 1, lum: 2.8, nuit: true }, puits: { w: 2, h: 2 }, panneau: { w: 1, h: 1, act: true },
  etal: { w: 2, h: 1 }, statue: { w: 1, h: 1, act: true }, buisson: { w: 1, h: 1 }, souche: { w: 1, h: 1 }, rondins: { w: 2, h: 1 }, foin: { w: 1, h: 1 },
  epouvantail: { w: 1, h: 1 }, nenuphar: { w: 1, h: 1, sol: true, libre: true }, roseaux: { w: 1, h: 1, libre: true }, pot_fleurs: { w: 1, h: 1 },
  champi_lum: { w: 1, h: 1, libre: true, lum: 1.8 }, pilier: { w: 1, h: 1 }, vache: { w: 2, h: 1 },
  palmier: { w: 1, h: 1 }, tombe: { w: 1, h: 1 }, sapin: { w: 1, h: 1, lum: 2.6, noel: true }, calendrier: { w: 1, h: 1, act: true, noel: true }, livres: { w: 1, h: 1, act: true, lum: 1.5 }, cristal: { w: 1, h: 1, lum: 2.6 },
};
function deco(m, k, x, y, o = {}) {
  const D2 = DECO[k], d = { k, x, y, w: o.w || D2.w, h: o.h || D2.h, ph: (x * 7 + y * 13) % 10, ...o };
  if (!m.interieur && !D2.sol) for (let j = y; j < y + d.h; j++) for (let i = x; i < x + d.w; i++) if (m.g[j] && i > 0 && j > 0 && i < m.w - 1 && j < m.h - 1 && SOLIDE.has(m.g[j][i]) && m.g[j][i] !== T.EAU) m.g[j][i] = m.sol;
  m.deco.push(d); if (!D2.libre && !o.libre) bloquer(m, x, y, d.w, d.h);
  return d;
}
function decoAlea(m, seed, k, n, filtre) {
  const r = rng(seed), D2 = DECO[k]; let mis = 0;
  for (let t = 0; t < 600 && mis < n; t++) {
    const x = 3 + Math.floor(r() * (m.w - 6)), y = 3 + Math.floor(r() * (m.h - 6)), g = m.g[y][x];
    if (filtre ? !filtre(g) : !(g === m.sol || g === T.HAUTE || g === T.FLEUR)) continue;
    let ok = true;
    for (let j = y; j < y + D2.h; j++) for (let i = x; i < x + D2.w; i++) { const gg = m.g[j]?.[i]; if (gg === undefined || m.bloc.has(K(i, j)) || gg === T.CHEMIN || gg === T.PONT || gg === T.PAVE || (filtre ? !filtre(gg) : SOLIDE.has(gg))) ok = false; }
    if (!ok || m.pnj.some(p => Math.hypot(p.x - x, p.y - y) < 3) || m.deco.some(d => Math.abs(d.x - x) < 2 && Math.abs(d.y - y) < 2)) continue;
    deco(m, k, x, y); mis++;
  }
}
// Coffre caché : loin de l'entrée, à un endroit accessible
function coffreCache(m, id, contenu, seed) {
  const ex = m.exits[0], st1 = ex.side === "w" ? [1, ex.a] : ex.side === "e" ? [m.w - 2, ex.a] : ex.side === "n" ? [ex.a, 1] : [ex.a, m.h - 2];
  const dist = new Map([[K(st1[0], st1[1]), 0]]), q = [st1];
  for (let qi = 0; qi < q.length; qi++) { const [x, y] = q[qi], d0 = dist.get(K(x, y));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 1 || ny < 1 || nx >= m.w - 1 || ny >= m.h - 1 || dist.has(K(nx, ny)) || solide(m, nx, ny)) continue; dist.set(K(nx, ny), d0 + 1); q.push([nx, ny]); } }
  let max = 0; for (const v of dist.values()) max = Math.max(max, v);
  const c = [], c2 = [];
  for (const [k, v] of dist) { const x = k % 1000, y = Math.floor(k / 1000), g = m.g[y][x];
    if (v < max * .5 || g === T.CHEMIN || g === T.PONT || g === T.SABLE || m.deco.some(d => Math.abs(d.x - x) < 2 && Math.abs(d.y - y) < 2)) continue;
    if (m.bats.some(b => Math.hypot(b.x + b.w / 2 - x, b.y + b.h / 2 - y) < 8) || m.pnj.some(p => Math.hypot(p.x - x, p.y - y) < 7) || dansVillage(m, x, y)) continue;
    let vs = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (SOLIDE.has(m.g[y + j]?.[i + x])) vs++;
    (vs >= 3 ? c : c2).push([x, y]); }
  const L = c.length ? c : c2; if (!L.length) return; const r = rng(seed), [x, y] = L[Math.floor(r() * L.length)];
  deco(m, "coffre", x, y, { id, contenu });
}
const dansVillage = (m, x, y) => !!(m.zonesVillage && m.zonesVillage.some(z => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1));

// Bâtiments : emprise (w × h), la porte est sur la rangée du bas. to = intérieur où l'on entre.
const BATS = { forge: "🔨 Forge", boutique: "🧪 Boutique", hopital: "➕ Hôpital", taverne: "🍺 Taverne", sanctuaire: "🔮 Sanctuaire", maison: "🏠 Maison", ferme: "🏠 Ferme", grange: "🌾 Grange", tente: "Tente", auberge: "🛏️ Auberge" };
function batiment(m, type, x, y, w, h, o = {}) {
  vider(m, x - 1, y - 2, w + 2, h + 3);
  const px = o.porte ?? x + Math.floor(w / 2);
  const b = { type, x, y, w, h, porte: { x: px, y: y + h - 1 }, to: o.to || null, nom: o.nom || BATS[type], v: o.v || 0, fen: [] };
  m.bats.push(b); bloquer(m, x, y, w, h);
  if (b.to) { m.bloc.delete(K(px, y + h - 1)); m.portes.push(b); }
  if (type !== "tente" && type !== "grange") { m.g[y + h][px] = T.CHEMIN;
    for (let i = 0; i < w; i++) { const c = x + i; if (Math.abs(c - px) >= 2 && i % 2 === (px - x) % 2) b.fen.push([c + .5, y + h - 2 + .5]); } }
  return b;
}
function carte(o) { const m = { pnj: [], exits: [], deco: [], bats: [], portes: [], bloc: new Set(), bestioles: [], sol: T.HERBE, ...o }; m.g = newGrid(m.w, m.h, m.sol); MAPS[m.id] = m; return m; }
// Intérieur : murs en haut (2 rangées), côtés et bas ; la sortie est au milieu du mur du bas
function interieur(id, nom, w, h, sol, mur, villageId) {
  const m = carte({ id, nom, w, h, sol, mur, interieur: true, villageId });
  for (let x = 0; x < w; x++) m.g[0][x] = m.g[1][x] = m.g[h - 1][x] = T.MURINT;
  for (let y = 0; y < h; y++) m.g[y][0] = m.g[y][w - 1] = T.MURINT;
  m.sortieX = Math.floor(w / 2); m.g[h - 1][m.sortieX] = T.SORTIE;
  return m;
}
// Habitant du bot (pnj.json) placé sur une carte. services : marche, forge, hopital, auberge, grimoire, oracle
function hab(id, x, y, o = {}) { const h = D.habitants[id] || { nom: o.nom || id }; return { id, nom: h.nom, x, y, role: "hab", look: LOOK[id] || lookAuto(id), ...o, event: h.event || o.event }; }
const tableau = (v, x, y) => ({ id: "tableau_" + v, nom: "Tableau des quêtes", x: x + .5, y: y + .5, role: "tableau", village: v, objet: true });
function lookAuto(id) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; const cols = ["#8a5a3a", "#5a7a9a", "#9a6a4a", "#6a8a4a", "#8a4a6a", "#4a6a8a", "#a07a3a", "#6a5a8a"], ch = ["#3a2a1a", "#6a4a2a", "#d8a040", "#1a1a1a", "#a05a2a", "#e0e0e0"]; return { corps: cols[h % cols.length], cheveux: ch[(h >> 3) % ch.length] }; }

const LOOK = {
  aldric: { corps: "#6a6a8a", cheveux: "#eeeeee", barbe: "#eeeeee", cape: "#4a4a6a" },
  mila: { corps: "#5a8a4a", cheveux: "#c0703a", tablier: "#e8e0c8" },
  agathe: { corps: "#2a2a3a", chapeau: "voile", chapeauC: "#f4f4f4", tablier: "#f4f4f4" },
  brom: { corps: "#8a5a3a", tablier: "#3e2a1a", barbe: "#4a2a12", cheveux: "#2a1a0a" },
  roland: { corps: "#4a6aa0", chapeau: "casque", cape: "#2a4a80" },
  pip: { corps: "#5a8a3a", chapeau: "capuche", chapeauC: "#3a6a2a" },
  lysandre: { corps: "#c04a6a", chapeau: "plume", chapeauC: "#8a2a4a", cheveux: "#f0d060" },
  tom: { corps: "#4a6a8a", chapeau: "chapeau", chapeauC: "#6a6a4a", barbe: "#cccccc" },
  pere_hiver: { corps: "#c0302a", chapeau: "bonnet", chapeauC: "#c0302a", barbe: "#ffffff", cheveux: "#ffffff", tablier: "#ffffff" },
  pimprenelle: { corps: "#2a8a3a", chapeau: "bonnet", chapeauC: "#2a8a3a", cheveux: "#e0a040" },
  gus: { corps: "#6a8a4a", tablier: "#f0e6d0", cheveux: "#3a2a1a", barbe: "#3a2a1a" },
  elise: { corps: "#5a4a9a", chapeau: "voile", chapeauC: "#d8d0f8", cheveux: "#f0f0f0" },
  orion: { corps: "#2e5a5a", chapeau: "capuche", chapeauC: "#1f4444", cape: "#c9a24a", barbe: "#d8d8d8" },
  gaspard: { corps: "#a07a3a", chapeau: "paille", chapeauC: "#e8c860", barbe: "#7a5a2a" },
  margot: { corps: "#d6a24a", tablier: "#f0e6c8", cheveux: "#a05a2a" },
  jules: { corps: "#6a8a4a", chapeau: "paille", chapeauC: "#d8b04a" },
  leon: { corps: "#d8a040", cheveux: "#8a4a1a" },
  berthe: { corps: "#d07a5a", tablier: "#f0e6d0", cheveux: "#a05a2a" },
  tobias: { corps: "#5a6a7a", cheveux: "#cccccc", barbe: "#cccccc" },
  lina: { corps: "#c27ad6", cheveux: "#d8a040" },
  bernard: { corps: "#8a6a4a", tablier: "#f0e6d0", cheveux: "#3a2a1a" },
  encapuchonne: { corps: "#2a2a30", chapeau: "capuche", chapeauC: "#1a1a20", cape: "#1a1a20" },
  rose: { corps: "#b06a8a", cheveux: "#e0e0e0" },
  olaf: { corps: "#a0522d", barbe: "#c07a3a", cheveux: "#c07a3a", chapeau: "bandeau", chapeauC: "#3a5a2a" },
  ingrid: { corps: "#8a4a3a", tablier: "#3e2a1a", cheveux: "#e0a040" },
  sven: { corps: "#5a5a4a", barbe: "#e0e0e0", cheveux: "#e0e0e0" },
  kalle: { corps: "#9a7a5a", tablier: "#f0e6d0", chapeau: "coiffe" },
  lars: { corps: "#6a4a3a", chapeau: "bandeau", chapeauC: "#a83a3a" },
  freya: { corps: "#4a6a4a", chapeau: "capuche", chapeauC: "#3a5a3a", cheveux: "#f0d060" },
  zahir: { corps: "#d8b070", chapeau: "turban", chapeauC: "#3a6ab0", barbe: "#3a2a1a", peau: "#c89a6a" },
  amina: { corps: "#b0503a", chapeau: "voile", chapeauC: "#e0a040", peau: "#c89a6a" },
  saida: { corps: "#6a3a8a", chapeau: "voile", chapeauC: "#a050c0", peau: "#b88a5a" },
  fennec: { corps: "#e0a040", chapeau: "turban", chapeauC: "#c0453a", peau: "#c89a6a" },
  rashid: { corps: "#3a6a8a", chapeau: "turban", chapeauC: "#f0e6d0", barbe: "#3a2a1a", peau: "#b88a5a" },
  yasmina: { corps: "#a83a6a", chapeau: "voile", chapeauC: "#e86a8a", peau: "#c89a6a" },
  elyndra: { corps: "#3a3a8a", chapeau: "mage", chapeauC: "#2a2a6a", cheveux: "#f0f0f0", cape: "#5a4ab0" },
  vael: { corps: "#4a7a9a", chapeau: "mage", chapeauC: "#2a5a7a", barbe: "#a0c8e0" },
  pyros: { corps: "#c0402a", chapeau: "mage", chapeauC: "#8a2a1a", cheveux: "#f08a24" },
  orsine: { corps: "#6a4a3a", cheveux: "#a0a0a0", chapeau: "voile", chapeauC: "#4a3a2a" },
  neree: { corps: "#3a8a7a", cheveux: "#2a4a6a", tablier: "#d8e8e0" },
  zinzolin: { corps: "#7a3aa0", chapeau: "chapeau", chapeauC: "#1a1a1a", cape: "#3a1a5a" },
  tim: { corps: "#8a8aa0", chapeau: "mage", chapeauC: "#6a6a80", cheveux: "#c07a3a" },
  orpheus: { corps: "#2a5a6a", chapeau: "mage", chapeauC: "#1a3a4a", barbe: "#d0d0d0" },
  morgane: { corps: "#3a2a4a", chapeau: "voile", chapeauC: "#2a1a3a", cheveux: "#c0c0c0" },
  ysolde: { corps: "#4a4a5a", chapeau: "voile", chapeauC: "#6a6a80", cheveux: "#d8d8d8" },
  corvin: { corps: "#5a4a3a", barbe: "#a0a0a0", cheveux: "#a0a0a0", cape: "#3a3a2a" },
  silhouette: { corps: "#c8c8e0", chapeau: "capuche", chapeauC: "#a8a8c8" },
};

const MAPS = {};
function defMaps() {
  // ================= FIRSTIA (village de départ)
  { const m = carte({ id: "firstia", nom: "🏰 Firstia", w: 32, h: 22, village: true, villageId: "firstia" });
    nature(m, 11, 0.14, 0, 0.05); vider(m, 2, 2, 28, 18); bordure(m, T.ARBRE);
    path(m, 1, 11, 31, 11);
    batiment(m, "forge", 2, 2, 6, 4, { porte: 4, to: "forge_firstia", nom: "🔨 Forge de Brom" });
    batiment(m, "boutique", 11, 2, 5, 4, { porte: 13, to: "boutique_firstia", nom: "🧪 Herboristerie de Mila" });
    batiment(m, "hopital", 18, 2, 6, 4, { porte: 20, to: "hopital_firstia" });
    batiment(m, "maison", 26, 2, 4, 4, { porte: 27, to: "maison_aldric", nom: "🏠 Maison d'Aldric", v: 1 });
    batiment(m, "taverne", 2, 15, 7, 4, { porte: 5, to: "taverne_firstia", nom: "🍺 Taverne du Slime Joyeux" });
    batiment(m, "sanctuaire", 22, 15, 6, 4, { porte: 24, to: "sanctuaire_firstia", nom: "🔮 Sanctuaire de l'Éveil" });
    path(m, 4, 6, 4, 11); path(m, 20, 6, 20, 11); path(m, 27, 6, 27, 11); path(m, 10, 13, 10, 19); path(m, 3, 19, 27, 19);
    fill(m, 11, 6, 10, 8, T.PAVE); fill(m, 15, 8, 2, 2, T.FONTAINE); m.g[8][19] = T.TABLEAU; m.fontaine = { x: 16, y: 9 };
    m.exits = [{ side: "e", a: 11, b: 12, to: "plaines", sx: 1.5, sy: 16.5 }];
    m.pnj = [
      hab("aldric", 13.5, 10.4), hab("roland", 28.5, 13.6), hab("pip", 15.5, 16.6, { erre: 2 }), hab("tom", 8.5, 9.5),
      hab("pere_hiver", 14.3, 7.3, { event: "noel", services: ["krampus"] }), hab("pimprenelle", 16.5, 13.9, { event: "noel", taille: .8, services: ["noel"] }),
      tableau("firstia", 19, 8),
    ];
    for (const [x, y] of [[11, 6], [20, 6], [11, 13], [20, 13]]) deco(m, "lampadaire", x, y);
    deco(m, "banc", 12, 9); deco(m, "banc", 17, 10);
    deco(m, "etal", 12, 15, { c: "#d84a4a", fruits: true }); deco(m, "etal", 17, 15, { c: "#3a7ac0" });
    deco(m, "tonneau", 9, 16); deco(m, "tonneau", 9, 17); deco(m, "caisse", 16, 5); deco(m, "caisse", 16, 4); deco(m, "tonneau", 8, 5);
    deco(m, "pot_fleurs", 19, 6); deco(m, "pot_fleurs", 22, 6); deco(m, "pot_fleurs", 26, 6); deco(m, "pot_fleurs", 23, 19, { libre: true });
    deco(m, "statue", 24, 9, { texte: "Statue du premier Éveilleur.\n« Quand la forêt murmure, un héros s'éveille. »" });
    deco(m, "panneau", 29, 10, { texte: "➡ Plaines de l'Éveil\nMonstres de niveau 1 à 10." });
    deco(m, "sapin", 18, 13); deco(m, "calendrier", 13, 13);
    for (const [x, y] of [[8, 8], [24, 12], [29, 17], [14, 18], [20, 18], [2, 9], [28, 15]]) deco(m, "buisson", x, y);
    m.bestioles = [{ k: "chat", x: 18.5, y: 12.5 }];
    m.respawn = { x: 15.5, y: 11.6 }; }
  { const m = interieur("forge_firstia", "🔨 Forge de Brom", 12, 9, T.DALLE, 1, "firstia");
    deco(m, "fourneau", 1, 2); deco(m, "armes", 5, 1); deco(m, "enclume", 5, 4); deco(m, "tonneau", 10, 2); deco(m, "tonneau", 10, 3); deco(m, "caisse", 9, 6); deco(m, "caisse", 10, 6); deco(m, "chaudron", 3, 2);
    m.pnj = [hab("brom", 6.6, 4.6, { services: ["forge"] })]; }
  { const m = interieur("boutique_firstia", "🧪 Herboristerie de Mila", 11, 9, T.PARQUET, 3, "firstia");
    deco(m, "etagere", 1, 2, { type: "potions" }); deco(m, "etagere", 8, 2, { type: "potions" }); deco(m, "comptoir", 3, 3, { w: 5, objets: ["🧪", "🔷", "🍵"] });
    deco(m, "tapis", 3, 5, { w: 5, h: 2, c: "#6a2a5a" }); deco(m, "caisse", 1, 6); deco(m, "tonneau", 9, 6); deco(m, "plante", 1, 4); deco(m, "plante", 9, 4);
    m.pnj = [hab("mila", 5.5, 2.6, { services: ["marche", "sac"], portee: 2.6 })]; }
  { const m = interieur("hopital_firstia", "➕ Hôpital de Firstia", 12, 9, T.DALLE2, 2, "firstia");
    for (const x of [1, 3, 5]) deco(m, "lit", x, 2, { c: "#7aa8d8" }); deco(m, "etagere", 9, 2, { type: "potions" }); deco(m, "plante", 1, 6); deco(m, "plante", 10, 6); deco(m, "tapis", 4, 5, { w: 4, h: 2, c: "#3a6fb0" });
    m.pnj = [hab("agathe", 8.5, 4.5, { services: ["hopital"] })]; }
  { const m = interieur("maison_aldric", "🏠 Maison d'Aldric", 10, 8, T.PARQUET, 3, "firstia");
    deco(m, "lit", 1, 2, { c: "#8a5a9a" }); deco(m, "biblio", 3, 2); deco(m, "cheminee", 6, 2); deco(m, "plante", 8, 2); deco(m, "table", 4, 4); deco(m, "chaise", 3, 4); deco(m, "chaise", 6, 4);
    deco(m, "tapis", 2, 5, { w: 5, h: 1, c: "#7a3a2a" }); deco(m, "coffre", 8, 5, { id: "c_aldric", contenu: { or: 40, items: { potion_soin: 1, petite_potion_soin: 2 } } }); }
  { const m = interieur("taverne_firstia", "🍺 Taverne du Slime Joyeux", 13, 9, T.PARQUET, 3, "firstia");
    deco(m, "comptoir", 1, 3, { w: 5, objets: ["🍺", "🍺", "🍖"] }); deco(m, "tonneau", 1, 2); deco(m, "tonneau", 5, 2); deco(m, "cheminee", 9, 2);
    for (const [x, y] of [[7, 4], [7, 6], [2, 6]]) { deco(m, "table", x, y, { objets: ["🍺"] }); deco(m, "chaise", x - 1, y); deco(m, "chaise", x + 2, y); }
    m.pnj = [{ id: "gus", nom: "Gus le tavernier", x: 3.5, y: 2.6, role: "service", services: ["auberge"], portee: 2.6, look: LOOK.gus, texte: "Bienvenue au Slime Joyeux ! Un lit, un ragoût, des rumeurs... tout se paie, l'ami." },
      hab("lysandre", 11.4, 5.5, { barde: true })]; }
  { const m = interieur("sanctuaire_firstia", "🔮 Sanctuaire de l'Éveil", 11, 9, T.DALLE, 4, "firstia");
    deco(m, "tapis", 4, 3, { w: 3, h: 5, c: "#4b4a8a" }); deco(m, "autel", 4, 2); deco(m, "vitrail", 2, 1); deco(m, "vitrail", 8, 1); deco(m, "banc", 1, 5); deco(m, "banc", 8, 5); deco(m, "bougie", 1, 2); deco(m, "bougie", 9, 2);
    m.pnj = [{ id: "elise", nom: "Oracle Elise", x: 5.5, y: 3.6, role: "service", services: ["oracle"], look: LOOK.elise, texte: "Le cristal de l'Éveil voit ce que tu es... et ce que tu pourrais devenir." },
      { id: "orion", nom: "Maître Orion", court: "Orion", x: 8.4, y: 3.7, role: "service", services: ["classe"], look: LOOK.orion, texte: "Je suis le Gardien des Voies. Guerrier, mage, archer, voleur ou prêtre... Chaque héros naît avec une voie, mais aucune voie n'est une prison." }]; }

  // ================= PLAINES DE L'ÉVEIL + Ferme des Trois Collines
  { const m = carte({ id: "plaines", nom: "🌾 Plaines de l'Éveil", w: 46, h: 34, region: "plaine" });
    nature(m, 21, 0.17, 0.3, 0.04); bordure(m, T.ARBRE);
    path(m, 1, 16, 44, 16); path(m, 24, 16, 24, 9);
    vider(m, 18, 1, 25, 12); fill(m, 33, 3, 9, 5, T.CHAMP);
    for (let x = 32; x <= 42; x++) { m.g[2][x] = T.BARRIERE; m.g[8][x] = T.BARRIERE; } for (let y = 2; y <= 8; y++) { m.g[y][32] = T.BARRIERE; m.g[y][42] = T.BARRIERE; }
    m.g[8][37] = T.CHAMP;
    batiment(m, "ferme", 26, 3, 5, 4, { porte: 28, to: "maison_margot", nom: "🏠 Ferme des Trois Collines" });
    batiment(m, "grange", 19, 2, 5, 4);
    path(m, 24, 9, 28, 7); m.g[11][27] = T.TABLEAU;
    m.zonesVillage = [{ id: "ferme_trois_collines", x0: 17, x1: 43, y0: 1, y1: 12, sx: 28.5, sy: 10.6 }];
    m.exits = [{ side: "w", a: 16, b: 17, to: "firstia", sx: 30.5, sy: 11.6 }, { side: "e", a: 16, b: 17, to: "rives", sx: 1.5, sy: 16.5, niveau: D.regions.rives.niveau_min }];
    m.pnj = [hab("gaspard", 31.5, 9.6, { services: ["marche"] }), hab("jules", 21.5, 11.4), hab("leon", 35.5, 9.8, { taille: .8 }), hab("biscuit", 27.5, 10.5, { erre: 2.5, forme: "chien" }), tableau("ferme_trois_collines", 27, 11)];
    deco(m, "foin", 18, 5); deco(m, "foin", 18, 4); deco(m, "vache", 19, 8); deco(m, "vache", 21, 7); deco(m, "epouvantail", 37, 5); deco(m, "tonneau", 31, 5); deco(m, "caisse", 31, 6);
    deco(m, "panneau", 3, 14, { texte: "⬅ Firstia" }); deco(m, "panneau", 42, 14, { texte: `➡ Rives du Serpent\nNiveau ${D.regions.rives.niveau_min} requis.` }); deco(m, "panneau", 22, 13, { texte: "⬆ Ferme des Trois Collines" });
    m.bestioles = [{ k: "poule", x: 23, y: 7 }, { k: "poule", x: 24.5, y: 7.5 }, { k: "poule", x: 29.5, y: 11 }];
    decoAlea(m, 101, "buisson", 9); decoAlea(m, 102, "souche", 5);
    m.nbMobs = 14; m.nbSpots = 7;
    coffreCache(m, "c_plaines", { or: 60, items: { potion_soin: 1, tisane_baies: 2 } }, 7); }
  { const m = interieur("maison_margot", "🏠 Ferme des Trois Collines", 10, 8, T.PARQUET, 0, "ferme_trois_collines");
    deco(m, "cheminee", 1, 2); deco(m, "chaudron", 3, 2); deco(m, "plante", 5, 2); deco(m, "lit", 8, 2, { c: "#c0553a" }); deco(m, "table", 4, 4); deco(m, "chaise", 3, 4); deco(m, "chaise", 6, 4);
    deco(m, "tonneau", 1, 5); deco(m, "foin", 1, 6); deco(m, "coffre", 8, 5, { id: "c_margot", contenu: { or: 30, items: { tisane_baies: 2, baie_sauvage: 4 } } });
    m.pnj = [hab("margot", 6.6, 5.7)]; }

  // ================= RIVES DU SERPENT + Pierrelune
  { const m = carte({ id: "rives", nom: "🏞️ Rives du Serpent", w: 46, h: 34, region: "rives" });
    nature(m, 31, 0.18, 0.25, 0.03); bordure(m, T.ARBRE);
    const n = noise2(77);
    for (let y = 0; y < m.h; y++) { const cx = 19 + Math.round((n(3, y, 6) - .5) * 8); for (let x = cx - 2; x <= cx + 2; x++) m.g[y][x] = Math.abs(x - cx) === 2 ? T.SABLE : T.EAU; }
    path(m, 1, 16, 44, 16); fill(m, 13, 16, 14, 2, T.PONT);
    for (let x = 13; x <= 26; x++) for (let y = 16; y <= 17; y++) if (m.g[y][x] === T.SABLE || m.g[y][x] === T.HERBE) m.g[y][x] = T.CHEMIN;
    vider(m, 26, 2, 16, 12);
    batiment(m, "boutique", 26, 3, 5, 4, { porte: 28, to: "boutique_pierrelune", nom: "🧺 Épicerie de Berthe" });
    batiment(m, "auberge", 35, 3, 5, 4, { porte: 37, to: "auberge_pierrelune", nom: "🛏️ Auberge de Pierrelune" });
    path(m, 27, 8, 39, 8); path(m, 31, 8, 31, 1); path(m, 31, 13, 31, 16); m.g[11][39] = T.TABLEAU;
    m.zonesVillage = [{ id: "pierrelune", x0: 25, x1: 42, y0: 1, y1: 14, sx: 36.5, sy: 13.6 }];
    m.exits = [{ side: "w", a: 16, b: 17, to: "plaines", sx: 44.5, sy: 16.5 }, { side: "n", a: 31, b: 32, to: "bois", sx: 31.5, sy: 32.5, niveau: D.regions.bois.niveau_min }, { side: "e", a: 16, b: 17, to: "nomades", sx: 1.5, sy: 16.5 }];
    m.pnj = [hab("tobias", 33.5, 12.6), hab("lina", 29.5, 12.4), hab("encapuchonne", 40.5, 12.8), hab("rose", 27.5, 10.6), tableau("pierrelune", 39, 11)];
    deco(m, "puits", 34, 10); deco(m, "lampadaire", 29, 10); deco(m, "lampadaire", 38, 10); deco(m, "pot_fleurs", 27, 7); deco(m, "pot_fleurs", 39, 7);
    deco(m, "tonneau", 40, 5); deco(m, "caisse", 25, 5); deco(m, "banc", 36, 12);
    deco(m, "panneau", 3, 14, { texte: "⬅ Plaines de l'Éveil" }); deco(m, "panneau", 33, 2, { texte: `⬆ Bois Profond\nNiveau ${D.regions.bois.niveau_min} requis.` }); deco(m, "panneau", 29, 14, { texte: "🏡 Pierrelune" }); deco(m, "panneau", 42, 14, { texte: "➡ Campement des Nomades\n⬆ puis la Ville des Magiciens" });
    decoAlea(m, 201, "nenuphar", 10, g => g === T.EAU); decoAlea(m, 202, "roseaux", 12, g => g === T.SABLE); decoAlea(m, 203, "buisson", 6); decoAlea(m, 204, "souche", 3);
    m.bestioles = [{ k: "canard", x: 19.5, y: 6 }, { k: "canard", x: 20, y: 26 }];
    m.nbMobs = 15; m.nbSpots = 5; m.riviere = true;
    coffreCache(m, "c_rives", { or: 120, items: { potion_soin: 2, antidote: 2 } }, 11); }
  { const m = interieur("boutique_pierrelune", "🧺 Épicerie de Berthe", 11, 9, T.PARQUET, 0, "pierrelune");
    deco(m, "etagere", 1, 2, { type: "potions" }); deco(m, "biblio", 8, 2); deco(m, "comptoir", 3, 3, { w: 5, objets: ["👑", "🧪", "💚"] }); deco(m, "caisse", 1, 6); deco(m, "caisse", 1, 5); deco(m, "tonneau", 9, 6); deco(m, "tapis", 3, 5, { w: 5, h: 2, c: "#2a5a6a" });
    m.pnj = [hab("berthe", 5.5, 2.6, { services: ["marche"], portee: 2.6 })]; }
  { const m = interieur("auberge_pierrelune", "🛏️ Auberge de Pierrelune", 12, 9, T.PARQUET, 3, "pierrelune");
    deco(m, "comptoir", 1, 3, { w: 4, objets: ["🍺", "🍞"] }); deco(m, "cheminee", 5, 2); deco(m, "lit", 8, 2, { c: "#3a7a5a" }); deco(m, "lit", 10, 2, { c: "#7a3a5a" }); deco(m, "table", 5, 5, { objets: ["🕯️"] }); deco(m, "chaise", 4, 5); deco(m, "chaise", 7, 5); deco(m, "tonneau", 1, 6); deco(m, "plante", 10, 6);
    m.pnj = [hab("bernard", 2.5, 2.6, { services: ["auberge"], portee: 2.6 })]; }

  // ================= CAMPEMENT DES NOMADES
  { const m = carte({ id: "nomades", nom: "⛺ Campement des Nomades", w: 36, h: 26, sol: T.SABLE, villageId: "campement_nomades" });
    bordure(m, T.ROCHER); const r = rng(61);
    for (let y = 1; y < m.h - 1; y++) for (let x = 1; x < m.w - 1; x++) if (r() < .03) m.g[y][x] = T.ROCHER;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { const d = Math.hypot(x - 27, y - 7); if (d < 3.3 && y > 0 && x < m.w - 1) m.g[y][x] = T.EAU; else if (d < 5.5 && y > 0 && x < m.w - 1 && m.g[y][x] !== T.ROCHER) m.g[y][x] = T.HERBE; }
    path(m, 1, 16, 18, 16); path(m, 17, 16, 17, 1);
    batiment(m, "tente", 5, 4, 3, 2, { v: 0 }); batiment(m, "tente", 10, 4, 3, 2, { v: 2 }); batiment(m, "tente", 5, 9, 3, 2, { v: 1 }); batiment(m, "tente", 23, 18, 4, 3, { v: 2 });
    m.g[13][11] = T.FEU; m.g[14][20] = T.TABLEAU;
    m.exits = [{ side: "w", a: 16, b: 17, to: "rives", sx: 44.5, sy: 16.5 }, { side: "n", a: 17, b: 18, to: "magiciens", sx: 17.5, sy: 26.5 }];
    m.pnj = [hab("zahir", 8.5, 14.6, { services: ["marche"] }), hab("amina", 22.5, 11.5), hab("saida", 3.5, 12.5), hab("fennec", 14.5, 19.5, { erre: 1.5 }), hab("rashid", 23.5, 14.6), hab("yasmina", 10.5, 8.6),
      { id: "feu_n", nom: "Feu de camp", x: 11.5, y: 14.6, role: "feu", objet: true }, tableau("campement_nomades", 20, 14)];
    for (const [x, y] of [[23, 4], [31, 5], [24, 11], [30, 10], [2, 3], [33, 20], [8, 21], [28, 13]]) deco(m, "palmier", x, y);
    deco(m, "livres", 14, 8, { texte: "bibliotheque" }); deco(m, "rondins", 12, 12); deco(m, "tonneau", 9, 12); deco(m, "caisse", 4, 6); deco(m, "lanterne", 16, 14); deco(m, "lanterne", 19, 18);
    deco(m, "panneau", 3, 14, { texte: "⬅ Rives du Serpent" }); deco(m, "panneau", 19, 2, { texte: "⬆ Ville des Magiciens" });
    m.respawn = { x: 17.5, y: 18.6 }; }

  // ================= VILLE DES MAGICIENS
  { const m = carte({ id: "magiciens", nom: "🔮 Ville des Magiciens", w: 36, h: 28, villageId: "ville_magiciens" });
    nature(m, 71, 0.12, 0, 0.06); vider(m, 2, 2, 32, 24); bordure(m, T.ARBRE);
    batiment(m, "sanctuaire", 4, 3, 7, 4, { porte: 7, to: "bibliotheque_magiciens", nom: "📚 Grande Bibliothèque" });
    batiment(m, "boutique", 25, 3, 6, 4, { porte: 27, to: "boutique_magiciens", nom: "✨ Boutique d'Orphéus" });
    batiment(m, "maison", 14, 3, 5, 4, { v: 2 }); batiment(m, "maison", 4, 21, 5, 4, { v: 2 }); batiment(m, "maison", 27, 21, 5, 4, { v: 1 });
    path(m, 17, 27, 17, 19); path(m, 7, 7, 12, 7); path(m, 23, 7, 27, 7); path(m, 16, 7, 16, 10);
    fill(m, 12, 10, 12, 10, T.PAVE); fill(m, 17, 13, 2, 2, T.FONTAINE); m.g[12][22] = T.TABLEAU; m.fontaine = { x: 18, y: 14 };
    m.exits = [{ side: "s", a: 17, b: 18, to: "nomades", sx: 17.5, sy: 1.5 }];
    m.pnj = [hab("elyndra", 16.5, 11.4), hab("vael", 21.5, 16.6), hab("pyros", 13.5, 16.6), hab("archibald", 25.5, 10.6, { forme: "hibou" }), hab("neree", 10.5, 13.6), hab("zinzolin", 19.5, 18.6, { erre: 1.5 }), hab("tim", 14.5, 19.4), tableau("ville_magiciens", 22, 12)];
    for (const [x, y] of [[12, 10], [23, 10], [12, 19], [23, 19]]) deco(m, "lampadaire", x, y);
    for (const [x, y] of [[3, 12], [32, 12], [9, 17], [27, 16]]) deco(m, "cristal", x, y);
    deco(m, "pot_fleurs", 6, 8); deco(m, "pot_fleurs", 29, 8); deco(m, "banc", 13, 12);
    m.respawn = { x: 17.5, y: 21.6 }; }
  { const m = interieur("bibliotheque_magiciens", "📚 Grande Bibliothèque", 12, 9, T.DALLE, 4, "ville_magiciens");
    deco(m, "biblio", 1, 2); deco(m, "biblio", 3, 2); deco(m, "biblio", 7, 2); deco(m, "biblio", 9, 2); deco(m, "table", 2, 5, { objets: ["📜", "🕯️"] }); deco(m, "table", 8, 5, { objets: ["📖"] }); deco(m, "bougie", 5, 2); deco(m, "tapis", 5, 4, { w: 2, h: 4, c: "#3a3a8a" });
    m.pnj = [hab("orsine", 5.5, 3.6, { services: ["grimoire"] })]; }
  { const m = interieur("boutique_magiciens", "✨ Boutique d'Orphéus", 11, 9, T.PARQUET, 4, "ville_magiciens");
    deco(m, "etagere", 1, 2, { type: "potions" }); deco(m, "etagere", 8, 2, { type: "potions" }); deco(m, "comptoir", 3, 3, { w: 5, objets: ["📜", "🔷", "🌙"] }); deco(m, "chaudron", 1, 5); deco(m, "cristal", 9, 6);
    m.pnj = [{ id: "orpheus", nom: D.villagesL.ville_magiciens.marchand, x: 5.5, y: 2.6, role: "service", services: ["marche"], portee: 2.6, look: LOOK.orpheus, texte: "Parchemins, potions, élixirs... La magie a un prix, voyageur." }]; }

  // ================= BOIS PROFOND + Camp des Bûcherons
  { const m = carte({ id: "bois", nom: "🌲 Bois Profond", w: 46, h: 34, sol: T.SOMBRE, region: "bois" });
    nature(m, 41, 0.3, 0.15, 0.01, T.ARBRE2);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.g[y][x] === T.HERBE) m.g[y][x] = T.SOMBRE;
    bordure(m, T.ARBRE2);
    path(m, 31, 33, 31, 21); path(m, 31, 21, 45, 21); path(m, 10, 12, 31, 21);
    vider(m, 4, 3, 17, 10); vider(m, 34, 6, 8, 7); path(m, 37, 12, 37, 20);
    batiment(m, "tente", 5, 4, 3, 2, { v: 0 }); batiment(m, "tente", 10, 4, 3, 2, { v: 1 }); batiment(m, "tente", 15, 4, 3, 2, { v: 2 });
    m.g[8][11] = T.FEU; m.g[11][4] = T.TABLEAU;
    m.zonesVillage = [{ id: "camp_bucherons", x0: 3, x1: 21, y0: 2, y1: 13, sx: 12.5, sy: 10.6 }];
    m.exits = [{ side: "s", a: 31, b: 32, to: "rives", sx: 31.5, sy: 1.5 }, { side: "e", a: 21, b: 22, to: "coeur", sx: 1.5, sy: 15.5, niveau: D.regions.coeur.niveau_min }];
    m.pnj = [hab("olaf", 9.5, 9.6, { services: ["marche"] }), hab("ingrid", 16.5, 8.6, { services: ["forge"] }), hab("sven", 6.5, 8.6), hab("kalle", 13.2, 10.6), hab("lars", 15.5, 11.6), hab("freya", 19.5, 11.6),
      { id: "feu", nom: "Feu de camp", x: 11.5, y: 9.6, role: "feu", objet: true }, tableau("camp_bucherons", 4, 11)];
    deco(m, "fourneau", 18, 6); deco(m, "enclume", 17, 9); deco(m, "rondins", 13, 9); deco(m, "souche", 9, 8); deco(m, "lanterne", 4, 8); deco(m, "lanterne", 20, 9); deco(m, "caisse", 7, 11); deco(m, "tonneau", 8, 11); deco(m, "rondins", 5, 9);
    deco(m, "panneau", 29, 30, { texte: "⬇ Rives du Serpent" }); deco(m, "panneau", 42, 19, { texte: `➡ Cœur de la Forêt\nNiveau ${D.regions.coeur.niveau_min} requis. Le Roi Slime y règne.` });
    decoAlea(m, 301, "champi_lum", 12, g => g === T.SOMBRE); decoAlea(m, 302, "souche", 6, g => g === T.SOMBRE);
    m.krampus = { x: 38, y: 9.5 };
    m.nbMobs = 16; m.nbSpots = 5;
    coffreCache(m, "c_bois", { or: 180, items: { potion_soin: 2, potion_mana: 2 } }, 13); }

  // ================= CŒUR DE LA FORÊT + antre du Roi Slime
  { const m = carte({ id: "coeur", nom: "🐝 Cœur de la Forêt", w: 40, h: 32, sol: T.SOMBRE, region: "coeur" });
    nature(m, 51, 0.32, 0.2, 0.06, T.ARBRE2);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.g[y][x] === T.HERBE) m.g[y][x] = T.SOMBRE;
    bordure(m, T.ARBRE2);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { const d = Math.hypot(x - 28, y - 12); if (d < 7.5 && y > 0 && y < m.h - 1 && x < m.w - 1) m.g[y][x] = d < 4.5 ? T.SABLE : d < 6 ? T.FLEUR : T.SOMBRE; }
    path(m, 1, 15, 22, 15); path(m, 22, 15, 22, 12);
    m.exits = [{ side: "w", a: 15, b: 16, to: "bois", sx: 44.5, sy: 21.5 }];
    m.boss = { x: 28.5, y: 11.5 };
    for (let i = 0; i < 8; i++) { if (i === 4) continue; const a = i * Math.PI / 4; deco(m, "pilier", Math.round(28 + Math.cos(a) * 6.6), Math.round(12 + Math.sin(a) * 6.6), { casse: i % 3 === 0 }); }
    deco(m, "panneau", 3, 13, { texte: "⬅ Bois Profond\n\nPlus loin, à l'est : l'antre du Roi Slime. Il se réveille quand 30 monstres du Cœur ont été vaincus." });
    decoAlea(m, 401, "champi_lum", 16, g => g === T.SOMBRE || g === T.FLEUR); decoAlea(m, 402, "souche", 4, g => g === T.SOMBRE);
    m.nbMobs = 13; m.nbSpots = 5;
    coffreCache(m, "c_coeur", { or: 400, items: { potion_royale: 2, elixir_lunaire: 1 } }, 17); }

  // ================= LE VILLAGE OUBLIÉ (caché dans la brume, on y va en suivant le lapin blanc)
  { const m = carte({ id: "oublie", nom: "🌙 Le Village Oublié", w: 30, h: 24, sol: T.SOMBRE, villageId: "village_oublie", brume: true });
    nature(m, 81, 0.2, 0.05, 0.02, T.ARBRE2);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.g[y][x] === T.HERBE) m.g[y][x] = T.SOMBRE;
    vider(m, 3, 3, 24, 18); bordure(m, T.ARBRE2);
    batiment(m, "maison", 5, 4, 5, 4, { porte: 7, to: "maison_morgane", nom: "🌙 Chaumière de Morgane", v: 2 }); batiment(m, "maison", 20, 4, 5, 4, { v: 0 });
    path(m, 1, 11, 14, 11); path(m, 7, 9, 7, 11); m.g[10][14] = T.TABLEAU;
    m.exits = [{ side: "w", a: 11, b: 12, to: "coeur", sx: 22.5, sy: 16.5 }];
    m.pnj = [hab("lapin_blanc", 10.5, 13.5, { erre: 2, forme: "lapin" }), hab("silhouette", 23.5, 10.5, { forme: "fantome" }), hab("ysolde", 19.5, 16.6), hab("corvin", 4.5, 16.5), tableau("village_oublie", 14, 10)];
    for (const [x, y] of [[17, 14], [19, 14], [21, 14], [23, 14], [17, 18], [21, 18], [23, 18], [19, 18]]) deco(m, "tombe", x, y);
    deco(m, "livres", 12, 6, { texte: "bibliotheque" }); deco(m, "lanterne", 11, 9); deco(m, "lanterne", 16, 12); deco(m, "lanterne", 25, 16); deco(m, "souche", 4, 19); deco(m, "champi_lum", 9, 18); deco(m, "champi_lum", 26, 9);
    deco(m, "panneau", 3, 9, { texte: "⬅ La brume... (retour au Cœur de la Forêt)" });
    m.respawn = { x: 14.5, y: 13.6 }; }
  { const m = interieur("maison_morgane", "🌙 Chaumière de Morgane", 10, 8, T.PARQUET, 4, "village_oublie");
    deco(m, "chaudron", 2, 3); deco(m, "etagere", 6, 2, { type: "potions" }); deco(m, "bougie", 1, 2); deco(m, "bougie", 8, 2); deco(m, "table", 4, 5, { objets: ["🔮", "🕯️"] }); deco(m, "tapis", 3, 3, { w: 4, h: 1, c: "#3a2a4a" });
    m.pnj = [hab("morgane", 4.5, 2.7, { services: ["marche"] })]; }

  for (const id in MAPS) { const m = MAPS[id];
    for (const ex of m.exits) ouvrir(m, ex);
    for (const p of m.pnj) { const tx = Math.floor(p.x), ty = Math.floor(p.y); if (!p.objet && !m.interieur && SOLIDE.has(m.g[ty][tx])) m.g[ty][tx] = m.sol; p.ox = p.x; p.oy = p.y; }
    for (const b of m.portes) { const I = MAPS[b.to]; I.retour = { map: id, x: b.porte.x + .5, y: b.porte.y + 1.7 }; I.batNom = b.nom; }
    if (m.interieur) m.respawn = { x: m.sortieX + .5, y: m.h - 1.7 };
  }
}
// Lieu de chaque village (pour le voyage rapide et le retour après un K.O.)
const LIEUX_VILLAGES = { firstia: ["firstia", 15.5, 11.6], ferme_trois_collines: ["plaines", 28.5, 10.6], pierrelune: ["rives", 36.5, 13.6], camp_bucherons: ["bois", 12.5, 10.6], campement_nomades: ["nomades", 17.5, 18.6], ville_magiciens: ["magiciens", 17.5, 21.6], village_oublie: ["oublie", 14.5, 13.6] };
function solide(m, x, y) {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) {
    for (const ex of m.exits) {
      if ((ex.side === "e" && x >= m.w) || (ex.side === "w" && x < 0)) { if (y >= ex.a && y <= ex.b) return false; }
      else if ((ex.side === "n" && y < 0) || (ex.side === "s" && y >= m.h)) { if (x >= ex.a && x <= ex.b) return false; }
    }
    return true;
  }
  return SOLIDE.has(m.g[y][x]) || m.bloc.has(K(x, y));
}

// ---------------------------------------------------------------- RENDU DES TUILES
let TS = 36, DPR = 1, cv, ctx, W = 0, H = 0;
const tileCache = {};
// v = variante (0-3) + 4 × image d'animation
function tuile(t, v) {
  const key = t + "_" + v; if (tileCache[key]) return tileCache[key]; const desert = v >= 1000; if (desert) v -= 1000;
  const s = Math.round(TS * DPR), c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d"), base = v & 3, fr = v >> 2, r = rng(t * 97 + base * 13 + 5), u = s / 32;
  let herbe = (b0 = "#4f8a3b", d = "#467d34") => { g.fillStyle = b0; g.fillRect(0, 0, s, s); g.fillStyle = d; for (let i = 0; i < 6; i++) g.fillRect(r() * s, r() * s, 2 * u, 3 * u); g.fillStyle = "#5c9a46"; for (let i = 0; i < 3; i++) g.fillRect(r() * s, r() * s, 1.5 * u, 1.5 * u); };
  let sombre = () => herbe("#2f5a2c", "#284f26");
  if (desert) { const sab = () => { g.fillStyle = "#c9b27a"; g.fillRect(0, 0, s, s); g.fillStyle = "#b59d66"; for (let i = 0; i < 8; i++) g.fillRect(r() * s, r() * s, 2 * u, 2 * u); }; herbe = sab; sombre = sab; }
  switch (t) {
    case T.HERBE: herbe(); break;
    case T.SOMBRE: sombre(); break;
    case T.HAUTE: { herbe("#3f7a30", "#356a28"); const sw = [0, 1.8, 0, -1.8][fr] * u;
      for (let i = 0; i < 9; i++) { const x = r() * s, y = s * (.4 + r() * .58), hh = (7 + r() * 5) * u; g.strokeStyle = i % 3 ? "#6fb84f" : "#8fd06a"; g.lineWidth = 1.6 * u; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + sw * .3, y - hh * .6, x + sw + (r() - .5) * 3 * u, y - hh); g.stroke(); } break; }
    case T.FLEUR: { herbe(); const sw = fr ? 1 : -1;
      for (let i = 0; i < 3; i++) { const col = ["#f2d64b", "#e86a8a", "#ffffff", "#9b7bf0"][Math.floor(r() * 4)]; const x = 5 * u + r() * 22 * u, y = 6 * u + r() * 22 * u;
        g.strokeStyle = "#3d7a2e"; g.lineWidth = 1.2 * u; g.beginPath(); g.moveTo(x, y + 5 * u); g.lineTo(x + sw * u, y); g.stroke();
        g.fillStyle = col; for (let k = 0; k < 5; k++) { const a = k * 1.256; g.beginPath(); g.arc(x + sw * u + Math.cos(a) * 1.8 * u, y + Math.sin(a) * 1.8 * u, 1.5 * u, 0, 7); g.fill(); }
        g.fillStyle = "#f9a03f"; g.beginPath(); g.arc(x + sw * u, y, 1 * u, 0, 7); g.fill(); } break; }
    case T.ARBRE: case T.ARBRE2: {
      t === T.ARBRE ? herbe() : sombre(); const sw = [0, 1, 0, -1][fr] * u;
      g.fillStyle = "#00000033"; g.beginPath(); g.ellipse(17 * u, 27 * u, 12 * u, 4 * u, 0, 0, 7); g.fill();
      g.fillStyle = "#6b4423"; g.fillRect(13 * u, 17 * u, 6 * u, 11 * u); g.fillStyle = "#5a381c"; g.fillRect(13 * u, 17 * u, 2 * u, 11 * u);
      const c1 = t === T.ARBRE ? "#2e6b2a" : "#1f4a24", c2 = t === T.ARBRE ? "#3d8a35" : "#2a6130", c3 = t === T.ARBRE ? "#55a845" : "#357a3a";
      g.fillStyle = c1; g.beginPath(); g.arc(16 * u + sw, 13 * u, 12.5 * u, 0, 7); g.fill();
      g.fillStyle = c2; g.beginPath(); g.arc(13 * u + sw * 1.3, 10 * u, 7.5 * u, 0, 7); g.fill(); g.beginPath(); g.arc(20.5 * u + sw * 1.3, 13 * u, 6.5 * u, 0, 7); g.fill();
      g.fillStyle = c3; g.beginPath(); g.arc(11.5 * u + sw * 1.5, 8 * u, 3.5 * u, 0, 7); g.fill();
      if (t === T.ARBRE2 && base % 2) { g.fillStyle = "#d84a4a"; g.beginPath(); g.arc(11 * u + sw, 15 * u, 1.6 * u, 0, 7); g.arc(21 * u + sw, 9 * u, 1.6 * u, 0, 7); g.fill(); }
      if (t === T.ARBRE && base === 3) { g.fillStyle = "#f0a0b8"; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc((8 + r() * 16) * u + sw, (5 + r() * 14) * u, 1.3 * u, 0, 7); g.fill(); } }
      break; }
    case T.EAU: { g.fillStyle = "#2f6fb0"; g.fillRect(0, 0, s, s); g.fillStyle = "#3a7cc0"; g.fillRect(0, 0, s, 4 * u);
      g.strokeStyle = "#6aa8e8"; g.lineWidth = 1.5 * u; for (let i = 0; i < 3; i++) { const y = (6 + i * 10 + (base * 3) % 6) * u, o = ((fr * 4 + i * 7) % 16) * u; g.beginPath(); g.moveTo(o, y); g.quadraticCurveTo(o + 6 * u, y - 3 * u, o + 12 * u, y); g.stroke(); }
      g.fillStyle = "#cfe8ff"; if ((fr + base) % 3 === 0) { g.beginPath(); g.arc((6 + base * 6) * u, (8 + fr * 5) * u, 1.2 * u, 0, 7); g.fill(); } break; }
    case T.SABLE: g.fillStyle = "#c9b27a"; g.fillRect(0, 0, s, s); g.fillStyle = "#b59d66"; for (let i = 0; i < 8; i++) g.fillRect(r() * s, r() * s, 1.5 * u, 1.5 * u); g.fillStyle = "#dcc690"; for (let i = 0; i < 4; i++) g.fillRect(r() * s, r() * s, 1.2 * u, 1.2 * u); break;
    case T.CHEMIN: g.fillStyle = "#b89463"; g.fillRect(0, 0, s, s); g.fillStyle = "#a6825a"; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(r() * s, r() * s, (1 + r() * 2) * u, 0, 7); g.fill(); } g.fillStyle = "#c8a476"; for (let i = 0; i < 4; i++) g.fillRect(r() * s, r() * s, 1.5 * u, 1.5 * u); break;
    case T.PAVE: { g.fillStyle = "#8a8378"; g.fillRect(0, 0, s, s);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = (i * 8 + (j % 2) * 4) * u, y = j * 8 * u; g.fillStyle = ["#b5ad9e", "#a89f8f", "#c2baa9"][Math.floor(r() * 3)]; g.beginPath(); g.roundRect(x + .8 * u, y + .8 * u, 6.4 * u, 6.4 * u, 2 * u); g.fill(); }
      break; }
    case T.PARQUET: { g.fillStyle = "#9a6a3c"; g.fillRect(0, 0, s, s);
      for (let j = 0; j < 4; j++) { g.fillStyle = j % 2 ? "#a87548" : "#93633a"; g.fillRect(0, j * 8 * u, s, 7.2 * u); g.fillStyle = "#6e4826"; const o = ((j * 11 + base * 5) % 24) * u; g.fillRect(o, j * 8 * u, 1 * u, 8 * u); g.fillRect(0, j * 8 * u + 7.2 * u, s, .8 * u); }
      break; }
    case T.DALLE: { g.fillStyle = "#6e6a66"; g.fillRect(0, 0, s, s); for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { g.fillStyle = (i + j + base) % 2 ? "#8a8580" : "#7d7873"; g.fillRect(i * 16 * u + u, j * 16 * u + u, 14 * u, 14 * u); } break; }
    case T.DALLE2: { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { g.fillStyle = (i + j) % 2 ? "#e8eef4" : "#cfdbe8"; g.fillRect(i * 16 * u, j * 16 * u, 16 * u, 16 * u); } g.strokeStyle = "#b8c8d8"; g.lineWidth = u; g.strokeRect(0, 0, s, s); break; }
    case T.MURINT: { // base = style, fr = 0 côté / 1 face / 2 haut
      const st2 = [["#8b5e34", "#6e4826", "#5a3a1e"], ["#7a756f", "#5e5a55", "#3e3a36"], ["#e6eef2", "#9fb4c4", "#7a90a4"], ["#c99a5a", "#b5864a", "#6b4423"], ["#3e3a6e", "#2c2a58", "#1e1c40"]][v % 5];
      const kind = Math.floor(v / 5);
      if (kind === 0) { g.fillStyle = "#2a1d14"; g.fillRect(0, 0, s, s); g.fillStyle = "#3a2a1e"; g.fillRect(0, 0, s, 3 * u); break; }
      if (kind === 2) { g.fillStyle = st2[2]; g.fillRect(0, 0, s, s); g.fillStyle = "#0003"; g.fillRect(0, s - 4 * u, s, 4 * u); g.fillStyle = "#fff2"; g.fillRect(0, s - 5 * u, s, 1 * u); break; }
      g.fillStyle = st2[0]; g.fillRect(0, 0, s, s);
      if (v % 5 === 1) { g.strokeStyle = st2[1]; g.lineWidth = u; for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) g.strokeRect((i * 16 + (j % 2) * 8) * u, j * 8 * u, 16 * u, 8 * u); }
      else if (v % 5 === 0) { g.fillStyle = st2[1]; for (let i = 0; i < 4; i++) g.fillRect(i * 8 * u, 0, 1 * u, s); }
      else if (v % 5 === 3) { g.fillStyle = st2[1]; for (let i = 0; i < 4; i++) g.fillRect(i * 8 * u + 2 * u, 0, 3 * u, 22 * u); }
      else if (v % 5 === 2) { g.fillStyle = st2[1]; g.fillRect(0, 14 * u, s, 3 * u); }
      else { g.fillStyle = "#f5e6a0"; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(r() * s, r() * 20 * u, .9 * u, 0, 7); g.fill(); } }
      g.fillStyle = v % 5 === 2 ? "#b8c8d8" : "#5a3a1e"; g.fillRect(0, 22 * u, s, 10 * u); g.fillStyle = "#0003"; g.fillRect(0, 22 * u, s, 1.5 * u); g.fillStyle = "#0004"; g.fillRect(0, s - 2 * u, s, 2 * u);
      break; }
    case T.SORTIE: { g.fillStyle = "#2a1d14"; g.fillRect(0, 0, s, s); const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, "#e8d8a8"); gr.addColorStop(1, "#fff8e0"); g.fillStyle = gr; g.fillRect(4 * u, 0, 24 * u, s);
      g.fillStyle = "#8a2a2a"; g.fillRect(6 * u, 2 * u, 20 * u, 10 * u); g.fillStyle = "#c8a040"; g.fillRect(7 * u, 3 * u, 18 * u, 1 * u); g.fillRect(7 * u, 10 * u, 18 * u, 1 * u); break; }
    case T.PONT: g.fillStyle = "#8b5e34"; g.fillRect(0, 0, s, s); g.fillStyle = "#6e4826"; for (let i = 0; i < 4; i++) g.fillRect(i * 8 * u, 0, 1.2 * u, s); g.fillStyle = "#a8743f"; g.fillRect(0, 0, s, 2 * u); break;
    case T.TOIT: g.fillStyle = ["#a8463a", "#3a6fa8", "#7a5aa8"][base % 3]; g.fillRect(0, 0, s, s); g.fillStyle = "#0002"; for (let i = 0; i < 4; i++) g.fillRect(0, i * 8 * u + 6 * u, s, 2 * u); break;
    case T.MUR: g.fillStyle = "#d9c9a3"; g.fillRect(0, 0, s, s); break;
    case T.PORTE: g.fillStyle = "#d9c9a3"; g.fillRect(0, 0, s, s); g.fillStyle = "#6b4423"; g.fillRect(7 * u, 4 * u, 18 * u, 28 * u); break;
    case T.ROCHER: herbe(); g.fillStyle = "#00000030"; g.beginPath(); g.ellipse(17 * u, 26 * u, 11 * u, 3.5 * u, 0, 0, 7); g.fill(); g.fillStyle = "#7d7d7d"; g.beginPath(); g.ellipse(16 * u, 19 * u, 11 * u, 9 * u, 0, 0, 7); g.fill(); g.fillStyle = "#9a9a9a"; g.beginPath(); g.ellipse(13 * u, 16 * u, 6 * u, 4 * u, 0, 0, 7); g.fill(); g.fillStyle = "#5c8a3e"; g.beginPath(); g.ellipse(20 * u, 13 * u, 4 * u, 2 * u, .3, 0, 7); g.fill(); break;
    case T.BARRIERE: herbe(); g.fillStyle = "#00000025"; g.fillRect(0, 22 * u, s, 3 * u); g.fillStyle = "#8b5e34"; g.fillRect(0, 12 * u, s, 3 * u); g.fillRect(0, 19 * u, s, 3 * u); g.fillStyle = "#6e4826"; g.fillRect(4 * u, 7 * u, 4 * u, 18 * u); g.fillRect(24 * u, 7 * u, 4 * u, 18 * u); g.fillStyle = "#a8743f"; g.fillRect(4 * u, 7 * u, 4 * u, 1.5 * u); g.fillRect(24 * u, 7 * u, 4 * u, 1.5 * u); break;
    case T.FONTAINE: { const R = base & 1, B = base & 2; g.fillStyle = "#9a9a9a"; g.fillRect(0, 0, s, s); g.fillStyle = "#b5b5b5"; g.fillRect(R ? 0 : 0, B ? s - 3 * u : 0, s, 3 * u);
      g.fillStyle = "#4f95d8"; g.fillRect(R ? 0 : 5 * u, B ? 0 : 5 * u, s - 5 * u, s - 5 * u);
      g.strokeStyle = "#8fc4f0"; g.lineWidth = 1.2 * u; const rr = (4 + fr * 3) * u; g.beginPath(); g.arc(R ? 0 : s, B ? 0 : s, rr, 0, 7); g.stroke();
      g.fillStyle = "#cfe8ff"; g.beginPath(); g.arc(R ? 0 : s, B ? 0 : s, 4 * u, 0, 7); g.fill(); g.fillStyle = "#e8e8e8"; g.beginPath(); g.arc(R ? 0 : s, B ? 0 : s, 2.2 * u, 0, 7); g.fill(); break; }
    case T.CHAMP: { g.fillStyle = "#8a6a3a"; g.fillRect(0, 0, s, s); const sw = [0, 1, 0, -1][fr] * u; g.strokeStyle = "#e3c04a"; g.lineWidth = 2 * u;
      for (let i = 0; i < 5; i++) { const x = (i * 6.5 + 3) * u; g.beginPath(); g.moveTo(x, s); g.lineTo(x + sw, 6 * u); g.stroke(); g.fillStyle = "#f0d060"; g.beginPath(); g.ellipse(x + sw, 5 * u, 1.6 * u, 3.5 * u, 0, 0, 7); g.fill(); } break; }
    case T.TENTE: sombre(); break;
    case T.FEU: sombre(); g.fillStyle = "#6a6a6a"; for (let i = 0; i < 8; i++) { const a = i * .785; g.beginPath(); g.arc(16 * u + Math.cos(a) * 10 * u, 22 * u + Math.sin(a) * 5 * u, 2.5 * u, 0, 7); g.fill(); } g.fillStyle = "#6b4423"; g.save(); g.translate(16 * u, 22 * u); g.rotate(.5); g.fillRect(-9 * u, -1.5 * u, 18 * u, 3 * u); g.rotate(-1); g.fillRect(-9 * u, -1.5 * u, 18 * u, 3 * u); g.restore(); break;
    case T.TABLEAU: herbe(); g.fillStyle = "#00000030"; g.fillRect(6 * u, 28 * u, 22 * u, 3 * u); g.fillStyle = "#6b4423"; g.fillRect(7 * u, 16 * u, 3 * u, 14 * u); g.fillRect(22 * u, 16 * u, 3 * u, 14 * u); g.fillStyle = "#a0703a"; g.fillRect(3 * u, 4 * u, 26 * u, 16 * u); g.fillStyle = "#6e4826"; g.fillRect(3 * u, 2 * u, 26 * u, 3 * u); g.fillStyle = "#f3ecd8"; g.fillRect(6 * u, 7 * u, 8 * u, 9 * u); g.fillRect(17 * u, 7 * u, 9 * u, 6 * u); g.fillStyle = "#d84a4a"; g.fillRect(9 * u, 6 * u, 2 * u, 2 * u); g.fillRect(21 * u, 6 * u, 2 * u, 2 * u); break;
  }
  tileCache[key] = c; return c;
}

// ---------------------------------------------------------------- ENTITÉS
const P = { x: 0, y: 0, dir: 0, anim: 0, invuln: 0, moving: false, pas: 0 }; // dir 0 bas 1 gauche 2 droite 3 haut
let map = null, mobs = [], spots = [], bestioles = [], respawnT = 0, input = { x: 0, y: 0 }, keys = {}, enCombat = false, uiOuverte = false, transit = false, fete = 0;

function entrerCarte(id, x, y, premier) {
  map = MAPS[id] || MAPS.firstia; S.map = map.id; P.x = x; P.y = y; mobs = []; spots = []; parts = []; villageAct = null;
  if (solide(map, Math.floor(P.x), Math.floor(P.y))) { const r = map.respawn || { x: 15.5, y: 11.6 }; P.x = r.x; P.y = r.y; }
  if (map.region) for (let i = 0; i < map.nbMobs; i++) spawnMob(true);
  if (map.boss && bossEveille()) spawnBoss();
  if (map.krampus && krampusPret()) spawnKrampus();
  if (map.region) { for (let i = 0; i < map.nbSpots; i++) spawnSpot("herbe"); if (map.riviere) for (let i = 0; i < 5; i++) spawnSpot("riviere"); }
  bestioles = map.bestioles.map(b => ({ ...b, ox: b.x, oy: b.y, vx: 0, vy: 0, t: rnd(0, 2), anim: rnd(0, 6), face: 1 }));
  if (map.id === "coeur" && chance(10 + 10 * SLOTS.reduce((a, k) => a + (S.equip[k] ? (O(S.equip[k].id).effets?.chance_village || 0) : 0), 0))) { const c = caseLibre(6); if (c) bestioles.push({ k: "lapin_blanc", x: c[0], y: c[1], ox: c[0], oy: c[1], vx: 0, vy: 0, t: 0, anim: 0, face: 1 }); }
  majVillage(true);
  zoneToast(map.nom + (map.region ? `\nNiveau ${D.regions[map.region].niveau_min}+` : "")); majHUD();
  P.tutoAlerte = false; if (id === "plaines") avancerTuto("sortir");
  if (!premier) sauver(true);
}
let villageAct = null;
// Appelé souvent : entrée / sortie d'un village (sac rangé, découverte, point de retour)
function majVillage(entree) {
  const v = villageIci();
  if (v && v !== villageAct) {
    if (!S.decouverts.includes(v)) { S.decouverts.push(v); toast(`🗺️ Village découvert : ${D.villagesL[v].nom}`); }
    const L = LIEUX_VILLAGES[v]; S.respawn = { map: L[0], x: L[1], y: L[2] }; viderSac(); if (!entree) zoneToast(D.villagesL[v].nom);
    if (!S.majVie) S.majVie = Date.now();
  }
  if (!v && villageAct) S.depart = villageAct;
  villageAct = v;
}
const bossEveille = () => (S.killsZone.coeur || 0) - (S.bossDernier || 0) >= D.config.expedition.boss_kills_requis;
const krampusPret = () => noelActif() && S.niv >= D.config.noel.krampus.niveau_min && (S.noelKills || 0) - (S.krampusDernier || 0) >= D.config.noel.krampus.kills_requis;
function transition(fn, duree = 260) {
  if (transit) return; transit = true; const f = $("fade"); f.classList.add("on");
  setTimeout(() => { try { fn(); } finally { setTimeout(() => { f.classList.remove("on"); transit = false; }, 80); } }, duree);
}
function entrerBat(b) {
  const I = MAPS[b.to]; son("porte");
  transition(() => { entrerCarte(b.to, I.sortieX + .5, I.h - 1.7); P.dir = 3; });
}
function sortirInterieur() {
  const r = map.retour; son("porte");
  transition(() => { entrerCarte(r.map, r.x, r.y); P.dir = 0; });
}
function caseLibre(minDist, filtre) {
  for (let k = 0; k < 300; k++) {
    const x = rint(2, map.w - 3), y = rint(2, map.h - 3), t = map.g[y][x];
    if (SOLIDE.has(t) || map.bloc.has(K(x, y)) || t === T.CHEMIN || t === T.PONT || t === T.EAU || t === T.PAVE || dansVillage(map, x, y)) continue;
    if (filtre && !filtre(x, y, t)) continue;
    if (Math.hypot(x - P.x, y - P.y) < minDist) continue;
    if (map.pnj.some(p => Math.hypot(p.x - x, p.y - y) < 5)) continue;
    return [x + .5, y + .5];
  }
  return null;
}
// Les monstres de la zone (poids du bot) ; un monstre n'apparaît que si son niveau <= niveau du joueur + 2, sinon le plus faible
function tablePoids() {
  const R = D.regions[map.region], t = { ...R.mobs };
  if (noelActif()) for (const [k, v] of Object.entries(D.config.noel.mobs[map.region] || {})) t[k] = v;
  const ok = {}; for (const [k, v] of Object.entries(t)) if (D.mobs[k] && D.mobs[k].niveau <= S.niv + D.config.expedition.ecart_mobs) ok[k] = v;
  if (Object.keys(ok).length) return ok;
  const faible = Object.keys(t).filter(k => D.mobs[k]).sort((a, b) => D.mobs[a].niveau - D.mobs[b].niveau)[0]; return { [faible]: 1 };
}
function spawnMob(debut) {
  const type = pickW(tablePoids()), c = caseLibre(debut ? 7 : 10); if (!c) return;
  const M2 = D.mobs[type], rare = !!M2.rare && chance(map.region === "plaine" ? D.config.expedition.chance_rare_firstia : 4);
  mobs.push({ type, rare, x: c[0], y: c[1], ox: c[0], oy: c[1], vx: 0, vy: 0, t: rnd(0, 2), stun: 0, anim: rnd(0, 6), face: 1, alerte: 0, apparition: debut ? 0 : .6 });
}
function spawnBoss() { const b = map.boss, emp = chance(D.config.expedition.boss_rare_chance); mobs.push({ type: emp ? D.zones.zone1.boss_rare : D.zones.zone1.boss, boss: true, x: b.x, y: b.y, ox: b.x, oy: b.y, vx: 0, vy: 0, t: 0, stun: 0, anim: 0, face: 1, alerte: 0, apparition: 0 }); }
function spawnKrampus() { const b = map.krampus, K2 = D.config.noel.krampus, dore = chance(K2.rare_chance); mobs.push({ type: dore ? K2.boss_rare : K2.boss, boss: true, x: b.x, y: b.y, ox: b.x, oy: b.y, vx: 0, vy: 0, t: 0, stun: 0, anim: 0, face: 1, alerte: 0, apparition: 0 }); }
function spawnSpot(kind) {
  let c;
  if (kind === "riviere") c = caseLibre(4, (x, y, t) => t === T.SABLE && [[1, 0], [-1, 0]].some(([a]) => map.g[y][x + a] === T.EAU));
  else c = caseLibre(4, (x, y, t) => t !== T.SABLE);
  if (c) spots.push({ kind, x: c[0], y: c[1] });
}

function bouge(e, dx, dy, r = .3) {
  const nx = e.x + dx, ny = e.y + dy;
  const ok = (x, y) => !solide(map, Math.floor(x - r), Math.floor(y - r * .2)) && !solide(map, Math.floor(x + r), Math.floor(y - r * .2)) && !solide(map, Math.floor(x - r), Math.floor(y + r)) && !solide(map, Math.floor(x + r), Math.floor(y + r));
  const pnjBloque = (x, y) => e === P && map.pnj.some(p => !p.objet && !pnjCache(p) && Math.hypot(p.x - x, p.y - y) < .7);
  let bx = false, by = false;
  if (ok(nx, e.y) && !pnjBloque(nx, e.y)) { e.x = nx; bx = true; }
  if (ok(e.x, ny) && !pnjBloque(e.x, ny)) { e.y = ny; by = true; }
  return bx || by;
}

// Petits animaux (poules, chat, canards)
function majBestioles(dt) {
  for (const b of bestioles) {
    b.t -= dt; const d = Math.hypot(P.x - b.x, P.y - b.y);
    if (b.k === "poule" && d < 1.6) { const k = 2.2 * dt / Math.max(.2, d); b.vx = (b.x - P.x) / d; b.vy = (b.y - P.y) / d; bouge(b, (b.x - P.x) * k, (b.y - P.y) * k, .2); b.anim += dt * 14; b.face = b.vx < 0 ? -1 : 1; if (Math.random() < dt * 3) son("cot"); continue; }
    if (b.t <= 0) { b.t = rnd(1.2, 3.5); const a = rnd(0, 6.28), go = Math.random() < .55; b.vx = go ? Math.cos(a) : 0; b.vy = go ? Math.sin(a) : 0; if (Math.hypot(b.x - b.ox, b.y - b.oy) > 2.5) { const k = Math.hypot(b.ox - b.x, b.oy - b.y); b.vx = (b.ox - b.x) / k; b.vy = (b.oy - b.y) / k; } }
    if (b.k === "lapin_blanc" && d < 2.5) { const k = 1.6 * dt / Math.max(.2, d); bouge(b, (b.x - P.x) * k * .5, (b.y - P.y) * k * .5, .2); b.anim += dt * 10; continue; }
    const sp = b.k === "chat" ? .7 : .9;
    if (b.k === "canard") { const nx = b.x + b.vx * sp * dt, ny = b.y + b.vy * sp * dt; if (map.g[Math.floor(ny)]?.[Math.floor(nx)] === T.EAU) { b.x = nx; b.y = ny; } else b.t = 0; }
    else if (b.vx || b.vy) bouge(b, b.vx * sp * dt, b.vy * sp * dt, .2);
    b.anim += dt * (b.vx || b.vy ? 9 : 2); if (b.vx) b.face = b.vx < 0 ? -1 : 1;
  }
}
// Habitants qui se promènent
function majPnj(dt) {
  for (const p of map.pnj) {
    if (!p.erre) continue;
    p.t = (p.t ?? 0) - dt;
    if (Math.hypot(P.x - p.x, P.y - p.y) < 1.8) { p.vx = p.vy = 0; p.moving = false; continue; }
    if (p.t <= 0) { p.t = rnd(1.5, 4); const go = Math.random() < .6, a = rnd(0, 6.28); p.vx = go ? Math.cos(a) : 0; p.vy = go ? Math.sin(a) : 0; if (Math.hypot(p.x - p.ox, p.y - p.oy) > p.erre) { const k = Math.hypot(p.ox - p.x, p.oy - p.y); p.vx = (p.ox - p.x) / k; p.vy = (p.oy - p.y) / k; } }
    p.moving = !!(p.vx || p.vy);
    if (p.moving) { const sp = (p.taille ? 1.6 : 1.1) * dt; if (Math.hypot(P.x - p.x - p.vx * sp, P.y - p.y - p.vy * sp) > .8) bouge(p, p.vx * sp, p.vy * sp, .25); p.anim = (p.anim || 0) + dt * 8; p.dir = Math.abs(p.vx) > Math.abs(p.vy) ? (p.vx < 0 ? 1 : 2) : (p.vy < 0 ? 3 : 0); }
  }
}

// ---------------------------------------------------------------- BOUCLE
let last = 0, horlogeT = 0;
let boutonsT = 0;
function boucle(t) {
  let dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
  if (S && map && !pause && !transit) S.tempsJeu = (S.tempsJeu || 0) + dt;
  if (ralenti > 0 && !pause) { ralenti -= dt; dt *= .35; }
  if (S && map && !enCombat && !uiOuverte && !transit && !pause) { if (hitStop > 0) hitStop -= dt; else maj(dt); majTextes(dt); }
  boutonsT -= dt; if (S && map && boutonsT <= 0) { boutonsT = .1; majBoutons(); } if (S && map) { majCombo(); majObjectif(); }
  if (S && map && !enCombat && !pause) { majParticules(dt, t / 1000); if (fete && !uiOuverte) celebrer(); }
  if (S && map && !pause) dessiner(t / 1000);
  musiqueT -= dt; if (S && musiqueT <= 0 && M.out) { musiqueT = .5; musique(PREFS.musique ? pisteVoulue() : null); }
  horlogeT -= dt; if (S && horlogeT <= 0) { horlogeT = 2; const n = nuit(); $("hheure").textContent = map?.interieur ? "🏠" : n > .7 ? "🌙" : n > .05 ? "🌅" : "☀️"; }
  requestAnimationFrame(boucle);
}
function maj(dt) {
  // déplacement joueur (et combat)
  let ix = input.x, iy = input.y;
  if (keys.ArrowLeft || keys.KeyA || keys.KeyQ) ix = -1; if (keys.ArrowRight || keys.KeyD) ix = 1;
  if (keys.ArrowUp || keys.KeyW || keys.KeyZ) iy = -1; if (keys.ArrowDown || keys.KeyS) iy = 1;
  majJoueurAction(dt, ix, iy); if (P.etat === "ko") { majMobs(dt); return; }
  majTuto(dt);
  if (P.invuln > 0) P.invuln -= dt;
  // portes des bâtiments (on entre en marchant dedans) + aide pour s'aligner
  for (const b of map.portes) {
    const cx = b.porte.x + .5;
    if (Math.floor(P.x) === b.porte.x && Math.floor(P.y - .05) === b.porte.y) { entrerBat(b); return; }
    if (iy < -.3 && Math.floor(P.y) === b.porte.y + 1 && Math.abs(P.x - cx) < .95) P.x += (cx - P.x) * Math.min(1, dt * 12);
  }
  if (map.interieur) {
    const cx = map.sortieX + .5;
    if (iy > .3 && P.y > map.h - 2.4 && Math.abs(P.x - cx) < 1.3) P.x += (cx - P.x) * Math.min(1, dt * 12);
    if (P.y > map.h - 1.12) { sortirInterieur(); return; }
  }
  // sorties de la carte
  for (const ex of map.exits) {
    const sortie = (ex.side === "e" && P.x > map.w - .4) || (ex.side === "w" && P.x < .4) || (ex.side === "n" && P.y < .4) || (ex.side === "s" && P.y > map.h - .4);
    if (!sortie) continue;
    if (ex.niveau && S.niv < ex.niveau) {
      toast(`🔒 Zone trop dangereuse : niveau ${ex.niveau} requis (tu es niveau ${S.niv}).`);
      if (ex.side === "e") P.x = map.w - 1.6; if (ex.side === "w") P.x = 1.6; if (ex.side === "n") P.y = 1.6; if (ex.side === "s") P.y = map.h - 1.6;
      return;
    }
    transition(() => entrerCarte(ex.to, ex.sx, ex.sy)); return;
  }
  majPnj(dt); majBestioles(dt);
  // monstres et projectiles
  majMobs(dt); majProjectiles(dt);
  // réapparition
  if (map.region) { respawnT -= dt; if (respawnT <= 0) { respawnT = 14; if (mobs.filter(m => !m.boss && !m.garde).length < map.nbMobs) spawnMob(false);
    if (map.boss && bossEveille() && !mobs.some(m => m.boss)) { spawnBoss(); toast("👑 Le sol tremble... Le Roi Slime s'est réveillé au cœur de la forêt !"); son("alerte"); }
    if (map.krampus && krampusPret() && !mobs.some(m => m.boss)) { spawnKrampus(); toast("👹 Le Krampus des Glaces est apparu dans une clairière, à l'est du camp !"); son("alerte"); } } }
  // village : sac rangé, régénération lente (hôpital, auberge et potions pour aller plus vite)
  villageT -= dt; if (villageT <= 0) { villageT = .5; majVillage(false); }
  const vi = villageIci(); if (vi) { const R = D.config.regeneration[vi === "firstia" ? "firstia" : "village"], s = st(); regenT += dt; const pas = R.minutes * 60 / R.pourcent; if (regenT >= pas) { regenT -= pas; if (S.hp < s.hpMax || S.mp < s.mpMax) { S.hp = Math.min(s.hpMax, S.hp + Math.max(1, Math.round(s.hpMax / 100))); S.mp = Math.min(s.mpMax, S.mp + Math.max(1, Math.round(s.mpMax / 100))); majHUD(); } } } else regenT = 0;
}

let villageT = 0, regenT = 0;
const AGRESSIFS = new Set(["loup", "meute_loups", "guepe", "serpent", "gobelin", "renne_enrage", "lutin_voleur", "golem_glace"]);
function cible() {
  let best = null, bd = 99;
  for (const b of bestioles) if (b.k === "lapin_blanc") { const d = Math.hypot(b.x - P.x, b.y - P.y); if (d < 1.6 && d < bd) { bd = d; best = { lapin: b }; } }
  for (const p of map.pnj) { if (pnjCache(p)) continue; const d = Math.hypot(p.x - P.x, p.y - P.y); if (d < (p.portee || 1.45) && d < bd) { bd = d; best = { pnj: p }; } }
  for (const s of spots) { const d = Math.hypot(s.x - P.x, s.y - P.y); if (d < 1.1 && d < bd) { bd = d; best = { spot: s }; } }
  for (const dc of map.deco) if (DECO[dc.k].act) { const d = Math.hypot(dc.x + dc.w / 2 - P.x, dc.y + dc.h / 2 - P.y); if (d < 1.35 && d < bd) { bd = d; best = { deco: dc }; } }
  for (const b of map.portes) { const d = Math.hypot(b.porte.x + .5 - P.x, b.porte.y + 1.1 - P.y); if (d < 1 && d < bd) { bd = d; best = { porte: b }; } }
  return best;
}

// ---------------------------------------------------------------- JOUR / NUIT ET PARTICULES
const CYCLE = 480; // une journée = 8 minutes
function nuit() { const t = (Date.now() / 1000 / CYCLE) % 1; if (t < .5) return 0; if (t < .6) return (t - .5) / .1; if (t < .85) return 1; if (t < .95) return 1 - (t - .85) / .1; return 0; }
let parts = [], vue = { x0: 0, y0: 0, x1: 20, y1: 20 };
function emettre(type, x, y, o = {}) { if (parts.length > 240) return; parts.push({ type, x, y, vx: 0, vy: 0, t: 0, vie: 1, ph: Math.random() * 6.28, ...o }); }
const compte = type => { let n = 0; for (const p of parts) if (p.type === type) n++; return n; };
function majParticules(dt, time) {
  const n = nuit(), foret = map.id === "bois" || map.id === "coeur", dedans = (x, y) => x > vue.x0 - 1 && x < vue.x1 + 1 && y > vue.y0 - 2 && y < vue.y1 + 1;
  if (!map.interieur) {
    if (n < .5 && !foret && Math.random() < dt * .7 && compte("papillon") < 6) emettre("papillon", rnd(vue.x0, vue.x1), rnd(vue.y0, vue.y1), { vie: rnd(7, 11), c: ["#ffd24a", "#ff8ac0", "#8ad0ff", "#ffffff"][rint(0, 3)] });
    if ((n > .35 || foret) && Math.random() < dt * (foret ? 2 : 3) * Math.max(n, .5) && compte("luciole") < (foret ? 14 : 20)) emettre("luciole", rnd(vue.x0, vue.x1), rnd(vue.y0, vue.y1), { vie: rnd(4, 8) });
    if (foret && Math.random() < dt * 1.4 && compte("feuille") < 12) emettre("feuille", rnd(vue.x0 - 2, vue.x1), vue.y0 - .5, { vie: 9, vy: rnd(.5, .9), c: ["#c8a040", "#a8c048", "#d87a30"][rint(0, 2)] });
    if (noelActif() && Math.random() < dt * 9 && compte("neige") < 60) emettre("neige", rnd(vue.x0 - 2, vue.x1), vue.y0 - .5, { vie: 9, vy: rnd(.5, 1.1) });
    if (map.brume && Math.random() < dt * 2 && compte("brume") < 14) emettre("brume", rnd(vue.x0 - 2, vue.x1), rnd(vue.y0, vue.y1), { vie: rnd(6, 9), vx: rnd(.1, .3) });
    if (map.fontaine && dedans(map.fontaine.x, map.fontaine.y) && Math.random() < dt * 14) emettre("goutte", map.fontaine.x + rnd(-.1, .1), map.fontaine.y - .3, { vx: rnd(-.9, .9), vy: -rnd(1.8, 2.6), vie: .75 });
  }
  for (const b of map.bats) { const s = STYLE_BAT[b.type]; if (s && s.chem && dedans(b.x + b.w * .75, b.y) && Math.random() < dt * 2.4) emettre("fumee", b.x + b.w * .78 + .15, b.y - 1.05, { vie: 3.2, vx: rnd(.08, .28), vy: -rnd(.35, .6) }); }
  for (const d of map.deco) {
    if (!dedans(d.x, d.y)) continue;
    if ((d.k === "fourneau" || d.k === "cheminee") && Math.random() < dt * 4) emettre("etincelle", d.x + d.w / 2 + rnd(-.3, .3), d.y + (d.k === "fourneau" ? .9 : .1), { vy: -rnd(.6, 1.2), vx: rnd(-.2, .2), vie: rnd(.6, 1.1) });
    if (d.k === "chaudron" && Math.random() < dt * 2.5) emettre("bulle", d.x + .5 + rnd(-.2, .2), d.y + .25, { vy: -rnd(.3, .5), vie: .9 });
    if (d.k === "autel" && Math.random() < dt * 3) emettre("eclat", d.x + 1.5 + rnd(-.6, .6), d.y + rnd(-.8, 0), { vy: -.3, vie: 1.2, c: "#b8a8ff" });
  }
  for (const p of map.pnj) {
    if (p.role === "feu" && Math.random() < dt * 7) emettre("etincelle", p.x + rnd(-.3, .3), p.y - .9, { vy: -rnd(.8, 1.6), vx: rnd(-.25, .25), vie: rnd(.6, 1.2) });
    if (p.barde && Math.random() < dt * 1.1) emettre("note", p.x + .3, p.y - 1.1, { vy: -.5, vx: rnd(-.2, .3), vie: 1.8, txt: Math.random() < .5 ? "♪" : "♫" });
  }
  for (const s of spots) if (s.kind === "riviere" && Math.random() < dt * 2) emettre("eclat", s.x + rnd(-.3, .3), s.y + rnd(-.3, .3), { vie: .7, c: "#bfe8ff" });
  for (const p of parts) {
    p.t += dt;
    switch (p.type) {
      case "papillon": p.vx = Math.cos(time * .7 + p.ph) * .9; p.vy = Math.sin(time * 1.3 + p.ph) * .5; break;
      case "luciole": p.vx = Math.sin(time * .8 + p.ph) * .35; p.vy = Math.cos(time * .6 + p.ph * 1.3) * .28; break;
      case "feuille": p.vx = Math.sin(time * 2 + p.ph) * .7; break;
      case "neige": p.vx = Math.sin(time * 1.3 + p.ph) * .4; break;
      case "goutte": case "herbe": p.vy += 5 * dt; break;
      case "fumee": p.vx += .04 * dt; break;
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
  parts = parts.filter(p => p.t < p.vie);
}
function celebrer() {
  const e = $("lvlup"); $("lvln").textContent = fete; fete = 0; fanfare("niveau");
  e.classList.remove("on"); void e.offsetWidth; e.classList.add("on"); setTimeout(() => e.classList.remove("on"), 2300);
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28; emettre("eclat", P.x, P.y - .6, { vx: Math.cos(a) * rnd(1.2, 2.4), vy: Math.sin(a) * rnd(1.2, 2.4), vie: 1, c: "#ffd76a" }); }
}

// ---------------------------------------------------------------- DESSIN
let lumCv = null, lumCtx = null;
function dessiner(time) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = map.interieur ? "#120c08" : "#0f1a12"; ctx.fillRect(0, 0, W, H);
  let camX = clamp(P.x * TS - W / 2, 0, Math.max(0, map.w * TS - W)) - (map.w * TS < W ? (W - map.w * TS) / 2 : 0);
  let camY = clamp(P.y * TS - H / 2, 0, Math.max(0, map.h * TS - H)) - (map.h * TS < H ? (H - map.h * TS) / 2 : 0);
  if (secousse > 0) { camX += (Math.random() - .5) * secousse * TS * .5; camY += (Math.random() - .5) * secousse * TS * .5; }
  const x0 = Math.max(0, Math.floor(camX / TS)), y0 = Math.max(0, Math.floor(camY / TS)), x1 = Math.min(map.w - 1, Math.ceil((camX + W) / TS)), y1 = Math.min(map.h - 1, Math.ceil((camY + H) / TS));
  vue = { x0: camX / TS, y0: camY / TS, x1: (camX + W) / TS, y1: (camY + H) / TS };
  const n = map.interieur ? 0 : nuit();
  const desert = map.sol === T.SABLE ? 1000 : 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = map.g[y][x]; ctx.drawImage(tuile(t, varTuile(x, y, time) + (desert && (t === T.ROCHER || t === T.TABLEAU || t === T.FEU) ? 1000 : 0)), x * TS - camX, y * TS - camY, TS, TS); }
  // décors posés au sol (tapis, nénuphars)
  for (const d of map.deco) if (DECO[d.k].sol) dessinerDeco(d, d.x * TS - camX, d.y * TS - camY, time, n);
  dessinerAlertes(camX, camY, time);
  // entités triées par profondeur
  const ents = [];
  for (const s of spots) ents.push({ y: s.y, f: () => dessinerSpot(s, s.x * TS - camX, s.y * TS - camY, time) });
  for (const p of map.pnj) ents.push({ y: p.y, f: () => dessinerPnj(p, p.x * TS - camX, p.y * TS - camY, time) });
  for (const m of mobs) ents.push({ y: m.y, f: () => dessinerMob(m, m.x * TS - camX, m.y * TS - camY, time) });
  for (const b of bestioles) ents.push({ y: b.y, f: () => dessinerBestiole(b, b.x * TS - camX, b.y * TS - camY, time) });
  for (const d of map.deco) if (!DECO[d.k].sol && d.x <= x1 + 1 && d.x + d.w >= x0 - 1 && d.y <= y1 + 2 && d.y + d.h >= y0 - 1) ents.push({ y: d.y + d.h - .02, f: () => dessinerDeco(d, d.x * TS - camX, d.y * TS - camY, time, n) });
  for (const b of map.bats) if (b.x <= x1 + 1 && b.x + b.w >= x0 - 1 && b.y - 2 <= y1 && b.y + b.h >= y0) ents.push({ y: b.y + b.h - .02, f: () => dessinerBat(b, b.x * TS - camX, b.y * TS - camY, time, n) });
  ents.push({ y: P.y, f: () => dessinerJoueur(P.x * TS - camX, P.y * TS - camY, time) });
  ents.sort((a, b) => a.y - b.y).forEach(e => e.f());
  // herbes hautes devant les pieds
  const herbeDevant = (ex, ey) => { const tx = Math.floor(ex), ty = Math.floor(ey); if (map.g[ty]?.[tx] !== T.HAUTE) return; const sy = ey * TS - camY + 2 * TS / 32, by = (ty + 1) * TS - camY; if (by <= sy) return; ctx.save(); ctx.beginPath(); ctx.rect(tx * TS - camX, sy, TS, by - sy); ctx.clip(); ctx.drawImage(tuile(T.HAUTE, varTuile(tx, ty, time)), tx * TS - camX, ty * TS - camY, TS, TS); ctx.restore(); };
  herbeDevant(P.x, P.y); for (const m of mobs) if (!m.boss) herbeDevant(m.x, m.y);
  dessinerProjectiles(camX, camY, time);
  dessinerParticules(camX, camY, time, false);
  eclairage(camX, camY, time, n);
  dessinerParticules(camX, camY, time, true);
  dessinerTextes(camX, camY);
  dessinerFlecheTuto(camX, camY, time);
  // indications : sorties, portes
  ctx.font = `bold ${TS * .45}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const ex of map.exits) {
    const mid = (ex.a + ex.b + 1) / 2; let x, y, ar;
    if (ex.side === "e") { x = map.w - .5; y = mid; ar = "➡"; } if (ex.side === "w") { x = .5; y = mid; ar = "⬅"; } if (ex.side === "n") { x = mid; y = .5; ar = "⬆"; } if (ex.side === "s") { x = mid; y = map.h - .5; ar = "⬇"; }
    const lock = ex.niveau && S.niv < ex.niveau;
    ctx.globalAlpha = .55 + Math.sin(time * 3) * .25; ctx.fillStyle = lock ? "#ff6b5b" : "#fff"; ctx.fillText(lock ? "🔒" : ar, x * TS - camX, y * TS - camY); ctx.globalAlpha = 1;
  }
  for (const b of map.portes) if (Math.hypot(b.porte.x + .5 - P.x, b.porte.y + 1 - P.y) < 2.6) bulle((b.porte.x + .5) * TS - camX, (b.porte.y - .55) * TS - camY + Math.sin(time * 3) * 2, b.nom, "#ffe6a8");
  if (map.interieur && Math.hypot(map.sortieX + .5 - P.x, map.h - 1 - P.y) < 2.2) bulle((map.sortieX + .5) * TS - camX, (map.h - .5) * TS - camY, "⬇ Sortir", "#fff");
}
function varTuile(x, y, time) {
  const t = map.g[y][x], b = (x * 7 + y * 13) % 4;
  switch (t) {
    case T.HAUTE: return b + 4 * ((Math.floor(time * 2.6 + x * .6 + y * .35) % 4 + 4) % 4);
    case T.ARBRE: case T.ARBRE2: return b + 4 * ((Math.floor(time * 1.3 + x * .5 + y * .3) % 4 + 4) % 4);
    case T.FLEUR: return b + 4 * (Math.floor(time * 1.5 + x * .4) % 2);
    case T.CHAMP: return 4 * ((Math.floor(time * 2 + x * .5) % 4 + 4) % 4);
    case T.EAU: return b + 4 * (Math.floor(time * 2 + x * .3 + y * .2) % 4);
    case T.FONTAINE: return (map.g[y][x - 1] === T.FONTAINE ? 1 : 0) + (map.g[y - 1][x] === T.FONTAINE ? 2 : 0) + 4 * (Math.floor(time * 3) % 3);
    case T.MURINT: { const st2 = map.mur || 0, below = map.g[y + 1]?.[x]; const kind = y === 0 ? 2 : (below !== undefined && below !== T.MURINT && below !== T.SORTIE && x > 0 && x < map.w - 1) ? 1 : 0; return st2 + 5 * kind; }
    default: return b;
  }
}
// Lumières : obscurité + halos (lampadaires, fenêtres, feux, lucioles)
function eclairage(camX, camY, time, n) {
  const foret = map.id === "bois" || map.id === "coeur" || map.id === "oublie";
  const a = map.interieur ? .3 : Math.max(n * .62 + (foret ? .2 : 0), map.brume ? .42 : 0);
  if (n > 0 && n < 1 && !map.interieur) { ctx.fillStyle = `rgba(255,120,50,${.12 * Math.sin(Math.PI * n)})`; ctx.fillRect(0, 0, W, H); }
  if (a < .02) return;
  const LS = .5, lw = Math.ceil(W * LS), lh = Math.ceil(H * LS);
  if (!lumCv) { lumCv = document.createElement("canvas"); lumCtx = lumCv.getContext("2d"); }
  if (lumCv.width !== lw || lumCv.height !== lh) { lumCv.width = lw; lumCv.height = lh; }
  const L = lumCtx; L.globalCompositeOperation = "source-over"; L.clearRect(0, 0, lw, lh);
  L.fillStyle = map.interieur ? `rgba(28,16,6,${a})` : `rgba(8,12,38,${a})`; L.fillRect(0, 0, lw, lh);
  L.globalCompositeOperation = "destination-out";
  const lums = [];
  const ajout = (x, y, r, k = 1) => { const sx = x * TS - camX, sy = y * TS - camY; if (sx < -r * TS || sy < -r * TS || sx > W + r * TS || sy > H + r * TS) return; lums.push([sx, sy, r * TS, k]); };
  ajout(P.x, P.y - .4, map.interieur ? 2.2 : 2.6, .8);
  for (const d of map.deco) { const D = DECO[d.k]; if (!D.lum || (D.nuit && n < .15) || (D.noel && !noelActif())) continue; const fl = d.k === "lampadaire" || d.k === "lanterne" ? 1 : .92 + Math.sin(time * 9 + d.ph) * .08; ajout(d.x + d.w / 2, d.y + (d.k === "lampadaire" ? -.9 : d.k === "lanterne" ? -.5 : d.h / 2), D.lum * fl, 1); }
  if (n > .2) for (const b of map.bats) for (const f of b.fen) ajout(f[0], f[1], 1.4, .8);
  for (const p of map.pnj) if (p.role === "feu") ajout(p.x, p.y - .5, 4.6 + Math.sin(time * 11) * .2, 1); else if (p.forme === "fantome" || p.id === "elyndra") ajout(p.x, p.y - .6, 2.2, .8);
  for (const b of bestioles) if (b.k === "lapin_blanc") ajout(b.x, b.y - .3, 2, .8);
  for (const s of spots) ajout(s.x, s.y, .9, .6);
  for (const p of parts) if (p.type === "luciole") ajout(p.x, p.y, .7, .7); else if (p.type === "etincelle") ajout(p.x, p.y, .4, .5);
  if (map.interieur) ajout(map.sortieX + .5, map.h - .6, 2.4, .8);
  if (map.boss && !map.interieur) for (const m of mobs) if (m.boss) ajout(m.x, m.y - .5, 3, .6);
  for (const [sx, sy, r, k] of lums) { const g = L.createRadialGradient(sx * LS, sy * LS, 0, sx * LS, sy * LS, r * LS); g.addColorStop(0, `rgba(0,0,0,${k})`); g.addColorStop(.55, `rgba(0,0,0,${k * .55})`); g.addColorStop(1, "rgba(0,0,0,0)"); L.fillStyle = g; L.beginPath(); L.arc(sx * LS, sy * LS, r * LS, 0, 7); L.fill(); }
  ctx.drawImage(lumCv, 0, 0, W, H);
  // halo chaud
  ctx.globalCompositeOperation = "lighter";
  for (const [sx, sy, r, k] of lums) { if (k < .9) continue; const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * .7); g.addColorStop(0, `rgba(255,170,80,${.16 * a})`); g.addColorStop(1, "rgba(255,170,80,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, r * .7, 0, 7); ctx.fill(); }
  ctx.globalCompositeOperation = "source-over";
}

// ---------------------------------------------------------------- BÂTIMENTS
const STYLE_BAT = {
  forge: { mur: "#8d8a86", mur2: "#6f6c68", toit: "#4a5560", toit2: "#38424c", motif: "pierre", chem: true, enseigne: "🔨" },
  boutique: { mur: "#eadfc4", mur2: "#7a5432", toit: "#2f7f86", toit2: "#24676d", motif: "colombage", auvent: ["#d84a4a", "#f5f0e6"], enseigne: "🧪" },
  hopital: { mur: "#f4f4f0", mur2: "#c8d0d8", toit: "#3a6fb0", toit2: "#2c5890", motif: "lisse", croix: true },
  maison: { mur: "#e6d4ac", mur2: "#7a5432", toit: "#a8463a", toit2: "#86362c", motif: "colombage", chem: true, fleurs: true },
  taverne: { mur: "#dcc69a", mur2: "#5a3a22", toit: "#6e4a2e", toit2: "#573a22", motif: "colombage", chem: true, enseigne: "🍺", fleurs: true },
  auberge: { mur: "#e2cfa6", mur2: "#6a4428", toit: "#8a3a5a", toit2: "#6e2c48", motif: "colombage", chem: true, enseigne: "🛏️" },
  sanctuaire: { mur: "#cfc9e0", mur2: "#9f97bf", toit: "#4b4a8a", toit2: "#3a3970", motif: "pierre", cristal: true },
  ferme: { mur: "#b98a58", mur2: "#8a5e34", toit: "#d8b04a", toit2: "#b8902e", motif: "planches", chem: true, chaume: true, fleurs: true },
  grange: { mur: "#a83a2e", mur2: "#7e2a20", toit: "#5a3a2a", toit2: "#462c1e", motif: "planches" },
};
function dessinerBat(b, X, Y, time, n) {
  const t = TS, u = TS / 32, Wp = b.w * t, Hp = b.h * t;
  if (b.type === "tente") return dessinerTente(b, X, Y, time);
  const s = STYLE_BAT[b.type], murH = 2 * t, murY = Y + Hp - murH, toitY = Y - .8 * t, toitB = murY + .25 * t;
  const toit = b.type === "maison" ? ["#a8463a", "#3a6fa8", "#7a5aa8"][b.v % 3] : s.toit;
  ctx.fillStyle = "#00000030"; ctx.beginPath(); ctx.ellipse(X + Wp / 2 + .2 * t, Y + Hp, Wp / 2 + .3 * t, .32 * t, 0, 0, 7); ctx.fill();
  // mur
  ctx.fillStyle = s.mur; ctx.fillRect(X, murY, Wp, murH);
  ctx.strokeStyle = s.mur2; ctx.fillStyle = s.mur2; ctx.lineWidth = u;
  if (s.motif === "pierre") { for (let r = 0; r < 6; r++) { const yy = murY + r * murH / 6; ctx.beginPath(); ctx.moveTo(X, yy); ctx.lineTo(X + Wp, yy); ctx.stroke(); for (let c = (r % 2) * .5; c < b.w; c += 1) { ctx.beginPath(); ctx.moveTo(X + c * t, yy); ctx.lineTo(X + c * t, yy + murH / 6); ctx.stroke(); } } }
  else if (s.motif === "colombage") { ctx.fillRect(X, murY, 3 * u, murH); ctx.fillRect(X + Wp - 3 * u, murY, 3 * u, murH); ctx.fillRect(X, murY + murH * .48, Wp, 2.5 * u); for (let c = 2; c < b.w - 1; c += 3) ctx.fillRect(X + c * t, murY, 2.5 * u, murH); ctx.save(); ctx.lineWidth = 2.2 * u; ctx.beginPath(); ctx.moveTo(X + 3 * u, murY + murH * .48); ctx.lineTo(X + t * .9, murY); ctx.moveTo(X + Wp - 3 * u, murY + murH * .48); ctx.lineTo(X + Wp - t * .9, murY); ctx.stroke(); ctx.restore(); }
  else if (s.motif === "planches") { for (let x = X + 5 * u; x < X + Wp; x += 6 * u) ctx.fillRect(x, murY, 1 * u, murH); }
  else { ctx.fillRect(X, murY + murH - 7 * u, Wp, 7 * u); }
  ctx.fillStyle = "#00000022"; ctx.fillRect(X, murY + murH - 4 * u, Wp, 4 * u);
  // fenêtres
  for (const [fx, fy] of b.fen) {
    const cx = X + (fx - b.x) * t, cy = Y + (fy - b.y) * t - 4 * u;
    ctx.fillStyle = s.mur2; ctx.fillRect(cx - 8 * u, cy - 7 * u, 16 * u, 14 * u);
    ctx.fillStyle = n > .2 ? `rgba(255,${200 + 20 * Math.sin(time * 3 + fx)},110,${.55 + .45 * n})` : "#8ec0e0"; ctx.fillRect(cx - 6.5 * u, cy - 5.5 * u, 13 * u, 11 * u);
    if (n <= .2) { ctx.fillStyle = "#ffffff70"; ctx.fillRect(cx - 5 * u, cy - 4.5 * u, 3 * u, 6 * u); }
    ctx.fillStyle = s.mur2; ctx.fillRect(cx - .8 * u, cy - 5.5 * u, 1.6 * u, 11 * u); ctx.fillRect(cx - 6.5 * u, cy - .8 * u, 13 * u, 1.6 * u);
    ctx.fillStyle = toit; ctx.fillRect(cx - 12 * u, cy - 7 * u, 4 * u, 14 * u); ctx.fillRect(cx + 8 * u, cy - 7 * u, 4 * u, 14 * u);
    if (s.fleurs) { ctx.fillStyle = "#6b4423"; ctx.fillRect(cx - 8 * u, cy + 7 * u, 16 * u, 3 * u); for (let i = 0; i < 4; i++) { ctx.fillStyle = ["#e86a8a", "#f2d64b", "#ffffff", "#e86a8a"][i]; ctx.beginPath(); ctx.arc(cx - 6 * u + i * 4 * u, cy + 6 * u + Math.sin(time * 2 + i) * .4 * u, 1.8 * u, 0, 7); ctx.fill(); } }
  }
  // porte
  const dx = X + (b.porte.x - b.x + .5) * t, bas = Y + Hp;
  if (b.type === "grange") {
    ctx.fillStyle = "#6e2a20"; ctx.fillRect(dx - 1.1 * t, bas - 1.6 * t, 2.2 * t, 1.6 * t); ctx.strokeStyle = "#f0e6d8"; ctx.lineWidth = 2.5 * u; ctx.strokeRect(dx - 1.1 * t, bas - 1.6 * t, 2.2 * t, 1.6 * t);
    ctx.beginPath(); ctx.moveTo(dx - 1.1 * t, bas - 1.6 * t); ctx.lineTo(dx, bas); ctx.lineTo(dx + 1.1 * t, bas - 1.6 * t); ctx.moveTo(dx - 1.1 * t, bas); ctx.lineTo(dx, bas - 1.6 * t); ctx.lineTo(dx + 1.1 * t, bas); ctx.moveTo(dx, bas - 1.6 * t); ctx.lineTo(dx, bas); ctx.stroke();
  } else {
    const ouverte = b.to && Math.hypot(P.x - (b.porte.x + .5), P.y - (b.porte.y + 1)) < 1.4;
    ctx.fillStyle = s.mur2; ctx.beginPath(); ctx.roundRect(dx - 11 * u, bas - 28 * u, 22 * u, 28 * u, [11 * u, 11 * u, 0, 0]); ctx.fill();
    if (ouverte) { const g = ctx.createLinearGradient(0, bas - 26 * u, 0, bas); g.addColorStop(0, "#1a100a"); g.addColorStop(1, "#5a3a1a"); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(dx - 9 * u, bas - 26 * u, 18 * u, 26 * u, [9 * u, 9 * u, 0, 0]); ctx.fill(); ctx.fillStyle = "#7a4a26"; ctx.fillRect(dx - 9 * u, bas - 20 * u, 4 * u, 20 * u); }
    else { ctx.fillStyle = "#7a4a26"; ctx.beginPath(); ctx.roundRect(dx - 9 * u, bas - 26 * u, 18 * u, 26 * u, [9 * u, 9 * u, 0, 0]); ctx.fill(); ctx.fillStyle = "#5e3818"; for (let i = -1; i <= 1; i++) ctx.fillRect(dx + i * 5 * u - .5 * u, bas - 24 * u, 1 * u, 24 * u); ctx.fillStyle = "#f5c542"; ctx.beginPath(); ctx.arc(dx + 5 * u, bas - 12 * u, 1.6 * u, 0, 7); ctx.fill(); }
    ctx.fillStyle = "#8a7a6a"; ctx.fillRect(dx - 12 * u, bas - 2 * u, 24 * u, 2 * u);
  }
  // auvent
  if (s.auvent) { const ay = murY + 1 * u, ah = 9 * u, nb = b.w * 3; for (let i = 0; i < nb; i++) { ctx.fillStyle = s.auvent[i % 2]; ctx.beginPath(); ctx.moveTo(X + i * Wp / nb, ay); ctx.lineTo(X + (i + 1) * Wp / nb, ay); ctx.lineTo(X + (i + 1) * Wp / nb, ay + ah); ctx.arc(X + (i + .5) * Wp / nb, ay + ah, Wp / nb / 2, 0, Math.PI); ctx.fill(); } }
  // croix de l'hôpital
  if (s.croix) { const cx = dx, cy = murY + 9 * u; ctx.fillStyle = "#fff"; ctx.fillRect(cx - 7 * u, cy - 7 * u, 14 * u, 14 * u); ctx.fillStyle = "#d83a3a"; ctx.fillRect(cx - 2 * u, cy - 5.5 * u, 4 * u, 11 * u); ctx.fillRect(cx - 5.5 * u, cy - 2 * u, 11 * u, 4 * u); }
  // toit
  const rx = X - .25 * t, rw = Wp + .5 * t;
  ctx.fillStyle = toit; ctx.beginPath(); ctx.moveTo(rx, toitB); ctx.lineTo(rx + .3 * t, toitY); ctx.lineTo(rx + rw - .3 * t, toitY); ctx.lineTo(rx + rw, toitB); ctx.fill();
  ctx.save(); ctx.clip(); ctx.fillStyle = "#00000028";
  if (s.chaume) { ctx.strokeStyle = "#a8802a"; ctx.lineWidth = 1.2 * u; for (let yy = toitY + 4 * u; yy < toitB; yy += 5 * u) { ctx.beginPath(); for (let xx = rx; xx < rx + rw; xx += 4 * u) ctx.lineTo(xx, yy + Math.sin(xx * .3) * 1.5 * u); ctx.stroke(); } }
  else for (let yy = toitY + 5 * u, k = 0; yy < toitB; yy += 6 * u, k++) { ctx.fillRect(rx, yy, rw, 1.4 * u); for (let xx = rx + (k % 2) * 4 * u; xx < rx + rw; xx += 8 * u) ctx.fillRect(xx, yy - 5 * u, 1 * u, 5 * u); }
  ctx.restore();
  ctx.fillStyle = "#ffffff30"; ctx.fillRect(rx + .3 * t, toitY, rw - .6 * t, 3 * u);
  ctx.fillStyle = s.toit2 && b.type !== "maison" ? s.toit2 : "#0004"; ctx.fillRect(rx, toitB - 3 * u, rw, 3 * u);
  ctx.fillStyle = "#00000030"; ctx.fillRect(X, toitB, Wp, 4 * u);
  // cheminée
  if (s.chem) { const cx = X + Wp * .78; ctx.fillStyle = "#7a6a60"; ctx.fillRect(cx, toitY - 10 * u, 10 * u, 20 * u); ctx.fillStyle = "#5a4a40"; ctx.fillRect(cx - 1.5 * u, toitY - 12 * u, 13 * u, 4 * u); ctx.fillStyle = "#00000025"; for (let i = 0; i < 3; i++) ctx.fillRect(cx, toitY - 6 * u + i * 6 * u, 10 * u, 1 * u); }
  // enseigne qui se balance
  if (s.enseigne) { const ex = dx + 16 * u, ey = murY + 4 * u; ctx.strokeStyle = "#2a2a2a"; ctx.lineWidth = 1.5 * u; ctx.beginPath(); ctx.moveTo(dx + 10 * u, ey); ctx.lineTo(ex + 6 * u, ey); ctx.stroke();
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(Math.sin(time * 1.6 + b.x) * .1); ctx.beginPath(); ctx.moveTo(-5 * u, 0); ctx.lineTo(-5 * u, 4 * u); ctx.moveTo(5 * u, 0); ctx.lineTo(5 * u, 4 * u); ctx.stroke();
    ctx.fillStyle = "#8b5e34"; ctx.beginPath(); ctx.roundRect(-8 * u, 4 * u, 16 * u, 14 * u, 2 * u); ctx.fill(); ctx.strokeStyle = "#5a3a1e"; ctx.stroke();
    ctx.font = `${10 * u}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(s.enseigne, 0, 11.5 * u); ctx.restore(); }
  // sanctuaire : tour et cristal
  if (s.cristal) { const cx = X + Wp / 2, ty = toitY - 1.1 * t; ctx.fillStyle = s.mur; ctx.fillRect(cx - 9 * u, ty + 6 * u, 18 * u, 1.2 * t); ctx.fillStyle = s.toit2; ctx.beginPath(); ctx.moveTo(cx - 12 * u, ty + 8 * u); ctx.lineTo(cx, ty - 6 * u); ctx.lineTo(cx + 12 * u, ty + 8 * u); ctx.fill();
    const pul = .6 + Math.sin(time * 2.5) * .4, cy = ty - 13 * u + Math.sin(time * 1.8) * 2 * u; ctx.fillStyle = `rgba(170,150,255,${.25 * pul})`; ctx.beginPath(); ctx.arc(cx, cy, 11 * u, 0, 7); ctx.fill();
    ctx.fillStyle = "#c8b8ff"; ctx.beginPath(); ctx.moveTo(cx, cy - 7 * u); ctx.lineTo(cx + 4 * u, cy); ctx.lineTo(cx, cy + 7 * u); ctx.lineTo(cx - 4 * u, cy); ctx.fill(); ctx.fillStyle = "#ffffffaa"; ctx.beginPath(); ctx.moveTo(cx, cy - 7 * u); ctx.lineTo(cx + 1.5 * u, cy); ctx.lineTo(cx, cy + 2 * u); ctx.fill();
    for (const k of [-1, 1]) { ctx.fillStyle = "#e8e4f4"; ctx.fillRect(dx + k * 15 * u - 2.5 * u, murY + 4 * u, 5 * u, murH - 4 * u); ctx.fillStyle = "#b8b0d8"; ctx.fillRect(dx + k * 15 * u - 3.5 * u, murY + 2 * u, 7 * u, 3 * u); } }
}
function dessinerTente(b, X, Y, time) {
  const t = TS, u = TS / 32, Wp = b.w * t, Hp = b.h * t, cols = [["#c0553a", "#e8d8b8"], ["#3a7ac0", "#e8d8b8"], ["#c0a03a", "#7a3a2a"]][b.v % 3];
  const base = Y + Hp, top = Y - .7 * t, cx = X + Wp / 2;
  ctx.fillStyle = "#00000035"; ctx.beginPath(); ctx.ellipse(cx + .2 * t, base, Wp / 2 + .2 * t, .3 * t, 0, 0, 7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.moveTo(X, base); ctx.lineTo(cx, top); ctx.lineTo(X + Wp, base); ctx.closePath(); ctx.clip();
  for (let i = 0; i < 8; i++) { ctx.fillStyle = cols[i % 2]; ctx.fillRect(X + i * Wp / 8, top, Wp / 8 + 1, base - top); }
  ctx.fillStyle = "#00000030"; ctx.fillRect(cx, top, Wp / 2, base - top); ctx.restore();
  ctx.fillStyle = "#1a120c"; ctx.beginPath(); ctx.moveTo(cx - .45 * t, base); ctx.lineTo(cx, base - 1.1 * t); ctx.lineTo(cx + .45 * t, base); ctx.fill();
  ctx.fillStyle = cols[0]; ctx.beginPath(); ctx.moveTo(cx, base - 1.1 * t); ctx.lineTo(cx + .45 * t, base); ctx.lineTo(cx + .6 * t, base - .2 * t); ctx.fill();
  ctx.strokeStyle = "#5a3a1e"; ctx.lineWidth = 1.5 * u; ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx, top - 10 * u); ctx.stroke();
  ctx.fillStyle = cols[0]; ctx.beginPath(); ctx.moveTo(cx, top - 10 * u); const w = Math.sin(time * 5 + b.x) * 2 * u; ctx.quadraticCurveTo(cx + 5 * u, top - 9 * u + w, cx + 10 * u, top - 7 * u + w); ctx.lineTo(cx, top - 5 * u); ctx.fill();
}

// ---------------------------------------------------------------- DÉCORS
function dessinerDeco(d, X, Y, time, n) {
  if (["palmier", "tombe", "sapin", "calendrier", "livres", "cristal"].includes(d.k)) return dessinerDecoExtra(d, X, Y, time, n);
  const t = TS, u = TS / 32, Wp = d.w * t, Hp = d.h * t, cx = X + Wp / 2, bas = Y + Hp;
  const ombreD = (rx, ry = .28) => { ctx.fillStyle = "#00000030"; ctx.beginPath(); ctx.ellipse(cx + 2 * u, bas - 3 * u, rx, rx * ry, 0, 0, 7); ctx.fill(); };
  const planche = (x, y, w, h, c = "#8b5e34", c2 = "#6e4826") => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); ctx.fillStyle = c2; ctx.fillRect(x, y + h - 2 * u, w, 2 * u); };
  switch (d.k) {
    case "tapis": { ctx.fillStyle = d.c || "#8a2a2a"; ctx.beginPath(); ctx.roundRect(X + 3 * u, Y + 3 * u, Wp - 6 * u, Hp - 6 * u, 3 * u); ctx.fill(); ctx.strokeStyle = "#d8b04a"; ctx.lineWidth = 2 * u; ctx.strokeRect(X + 6 * u, Y + 6 * u, Wp - 12 * u, Hp - 12 * u); ctx.fillStyle = "#d8b04a55"; for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) { ctx.save(); ctx.translate(X + (i + .5) * t, Y + (j + .5) * t); ctx.rotate(.785); ctx.fillRect(-4 * u, -4 * u, 8 * u, 8 * u); ctx.restore(); } break; }
    case "nenuphar": { const ox = Math.sin(time * .8 + d.ph) * 2 * u; ctx.fillStyle = "#3c8a3a"; ctx.beginPath(); ctx.arc(cx + ox, Y + 18 * u, 8 * u, .4, 5.9); ctx.lineTo(cx + ox, Y + 18 * u); ctx.fill(); if (d.ph % 3 === 0) { ctx.fillStyle = "#f0a0c8"; ctx.beginPath(); ctx.arc(cx + ox + 2 * u, Y + 15 * u, 3 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#fff0a0"; ctx.beginPath(); ctx.arc(cx + ox + 2 * u, Y + 15 * u, 1.2 * u, 0, 7); ctx.fill(); } break; }
    case "roseaux": { for (let i = 0; i < 5; i++) { const x = X + (5 + i * 5.5) * u, sw = Math.sin(time * 1.8 + i + d.ph) * 2.5 * u; ctx.strokeStyle = "#5a8a3a"; ctx.lineWidth = 1.5 * u; ctx.beginPath(); ctx.moveTo(x, bas); ctx.quadraticCurveTo(x, bas - 12 * u, x + sw, bas - 22 * u); ctx.stroke(); if (i % 2 === 0) { ctx.fillStyle = "#6a4a2a"; ctx.beginPath(); ctx.ellipse(x + sw * .9, bas - 20 * u, 1.6 * u, 4 * u, 0, 0, 7); ctx.fill(); } } break; }
    case "comptoir": { planche(X, Y - 4 * u, Wp, 12 * u, "#a8743f", "#8b5e34"); ctx.fillStyle = "#7a4a26"; ctx.fillRect(X, Y + 8 * u, Wp, Hp - 8 * u); ctx.fillStyle = "#5e3818"; for (let x = X + 8 * u; x < X + Wp; x += 10 * u) ctx.fillRect(x, Y + 10 * u, 1.2 * u, Hp - 12 * u);
      if (d.objets) { ctx.font = `${12 * u}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; d.objets.forEach((o, i) => ctx.fillText(o, X + (i + .7) * Wp / (d.objets.length + .4), Y - 2 * u)); } break; }
    case "enclume": { ombreD(12 * u); ctx.fillStyle = "#6b4423"; ctx.fillRect(cx - 7 * u, bas - 12 * u, 14 * u, 10 * u); ctx.fillStyle = "#3a3a40"; ctx.beginPath(); ctx.moveTo(cx - 13 * u, bas - 20 * u); ctx.lineTo(cx + 10 * u, bas - 20 * u); ctx.quadraticCurveTo(cx + 15 * u, bas - 18 * u, cx + 9 * u, bas - 15 * u); ctx.lineTo(cx + 5 * u, bas - 15 * u); ctx.lineTo(cx + 4 * u, bas - 12 * u); ctx.lineTo(cx - 4 * u, bas - 12 * u); ctx.lineTo(cx - 5 * u, bas - 15 * u); ctx.lineTo(cx - 9 * u, bas - 15 * u); ctx.fill(); ctx.fillStyle = "#6a6a72"; ctx.fillRect(cx - 12 * u, bas - 20 * u, 21 * u, 1.5 * u); break; }
    case "fourneau": { ctx.fillStyle = "#5a524c"; ctx.fillRect(X + 2 * u, Y - t, Wp - 4 * u, Hp + t); ctx.strokeStyle = "#3e3834"; ctx.lineWidth = u; for (let r = 0; r < 6; r++) { const yy = Y - t + r * 16 * u; ctx.beginPath(); ctx.moveTo(X + 2 * u, yy); ctx.lineTo(X + Wp - 2 * u, yy); ctx.stroke(); }
      const fy = bas - 26 * u; ctx.fillStyle = "#1a0e08"; ctx.beginPath(); ctx.roundRect(cx - 18 * u, fy, 36 * u, 22 * u, [16 * u, 16 * u, 0, 0]); ctx.fill();
      for (let i = 0; i < 4; i++) { const fl = Math.sin(time * 12 + i * 1.7) * 3 * u; ctx.fillStyle = ["#f04a14", "#f08a24", "#ffc84a", "#fff0a0"][i]; ctx.beginPath(); ctx.ellipse(cx, bas - 8 * u - i * 2 * u, (14 - i * 3) * u, (9 - i * 1.5) * u + fl, 0, Math.PI, 0); ctx.fill(); }
      ctx.fillStyle = "#3e3834"; ctx.fillRect(X, bas - 5 * u, Wp, 5 * u); break; }
    case "etagere": case "biblio": { ctx.fillStyle = "#6b4423"; ctx.fillRect(X + 1 * u, Y - t, Wp - 2 * u, Hp + t - 2 * u); ctx.fillStyle = "#3e2a1a"; ctx.fillRect(X + 3 * u, Y - t + 2 * u, Wp - 6 * u, Hp + t - 6 * u);
      for (let r = 0; r < 4; r++) { const yy = Y - t + 2 * u + r * 15 * u; ctx.fillStyle = "#8b5e34"; ctx.fillRect(X + 2 * u, yy + 13 * u, Wp - 4 * u, 2 * u);
        for (let i = 0; i < d.w * 5; i++) { const xx = X + 4 * u + i * 6 * u; if (xx > X + Wp - 8 * u) break;
          if (d.k === "biblio") { ctx.fillStyle = ["#a83a2e", "#3a6fa8", "#3a8a4a", "#d8b04a", "#7a4aa8"][(i * 3 + r) % 5]; ctx.fillRect(xx, yy + 3 * u + (i % 3) * u, 4.5 * u, 10 * u - (i % 3) * u); }
          else { ctx.fillStyle = ["#e04a6a", "#4a8ae0", "#5ac85a", "#e0c04a"][(i + r) % 4]; ctx.beginPath(); ctx.roundRect(xx, yy + 6 * u, 4.5 * u, 7 * u, 1.5 * u); ctx.fill(); ctx.fillStyle = "#ffffff80"; ctx.fillRect(xx + 1 * u, yy + 7 * u, 1 * u, 3 * u); ctx.fillStyle = "#c8b090"; ctx.fillRect(xx + 1.2 * u, yy + 4 * u, 2 * u, 2 * u); } } } break; }
    case "lit": { ombreD(12 * u); ctx.fillStyle = "#6b4423"; ctx.fillRect(X + 2 * u, Y - 2 * u, Wp - 4 * u, Hp); ctx.fillStyle = "#f4f0e8"; ctx.fillRect(X + 4 * u, Y + 1 * u, Wp - 8 * u, Hp - 6 * u); ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.roundRect(X + 6 * u, Y + 3 * u, Wp - 12 * u, 9 * u, 3 * u); ctx.fill(); ctx.fillStyle = d.c || "#7aa8d8"; ctx.fillRect(X + 4 * u, Y + 16 * u, Wp - 8 * u, Hp - 21 * u); ctx.fillStyle = "#ffffff40"; ctx.fillRect(X + 4 * u, Y + 16 * u, Wp - 8 * u, 3 * u); break; }
    case "table": { ombreD(Wp * .45); ctx.fillStyle = "#5e3818"; ctx.fillRect(X + 5 * u, bas - 12 * u, 3 * u, 11 * u); ctx.fillRect(X + Wp - 8 * u, bas - 12 * u, 3 * u, 11 * u); planche(X + 2 * u, Y + 6 * u, Wp - 4 * u, 12 * u, "#a8743f", "#7a4a26");
      if (d.objets) { ctx.font = `${11 * u}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; d.objets.forEach((o, i) => ctx.fillText(o, X + (i + 1) * Wp / (d.objets.length + 1), Y + 8 * u)); } break; }
    case "chaise": { ctx.fillStyle = "#7a4a26"; ctx.fillRect(cx - 6 * u, bas - 14 * u, 12 * u, 4 * u); ctx.fillRect(cx - 6 * u, bas - 10 * u, 2 * u, 8 * u); ctx.fillRect(cx + 4 * u, bas - 10 * u, 2 * u, 8 * u); ctx.fillRect(cx - 6 * u, bas - 24 * u, 12 * u, 3 * u); ctx.fillRect(cx - 6 * u, bas - 24 * u, 2 * u, 10 * u); ctx.fillRect(cx + 4 * u, bas - 24 * u, 2 * u, 10 * u); break; }
    case "tonneau": { ombreD(11 * u); ctx.fillStyle = "#8b5e34"; ctx.beginPath(); ctx.roundRect(cx - 10 * u, bas - 26 * u, 20 * u, 23 * u, 6 * u); ctx.fill(); ctx.fillStyle = "#6e4826"; for (let i = -1; i <= 1; i++) ctx.fillRect(cx + i * 6 * u - .5 * u, bas - 25 * u, 1 * u, 21 * u); ctx.fillStyle = "#4a4a50"; ctx.fillRect(cx - 10 * u, bas - 21 * u, 20 * u, 2 * u); ctx.fillRect(cx - 10 * u, bas - 9 * u, 20 * u, 2 * u); ctx.fillStyle = "#a8743f"; ctx.beginPath(); ctx.ellipse(cx, bas - 25 * u, 9 * u, 3 * u, 0, 0, 7); ctx.fill(); break; }
    case "caisse": { ombreD(11 * u); ctx.fillStyle = "#a8743f"; ctx.fillRect(cx - 11 * u, bas - 22 * u, 22 * u, 20 * u); ctx.strokeStyle = "#6e4826"; ctx.lineWidth = 2 * u; ctx.strokeRect(cx - 11 * u, bas - 22 * u, 22 * u, 20 * u); ctx.beginPath(); ctx.moveTo(cx - 11 * u, bas - 22 * u); ctx.lineTo(cx + 11 * u, bas - 2 * u); ctx.moveTo(cx + 11 * u, bas - 22 * u); ctx.lineTo(cx - 11 * u, bas - 2 * u); ctx.stroke(); break; }
    case "cheminee": { ctx.fillStyle = "#7a706a"; ctx.fillRect(X, Y - t, Wp, Hp + t); ctx.fillStyle = "#5a524c"; ctx.fillRect(X - 2 * u, Y - t * .1, Wp + 4 * u, 5 * u); ctx.fillStyle = "#1a0e08"; ctx.beginPath(); ctx.roundRect(cx - 18 * u, bas - 22 * u, 36 * u, 22 * u, [12 * u, 12 * u, 0, 0]); ctx.fill();
      for (let i = 0; i < 4; i++) { const fl = Math.sin(time * 11 + i * 2.1) * 2.5 * u; ctx.fillStyle = ["#f04a14", "#f08a24", "#ffc84a", "#fff0a0"][i]; ctx.beginPath(); ctx.ellipse(cx + Math.sin(time * 7 + i) * u, bas - 4 * u - i * 1.5 * u, (12 - i * 2.8) * u, (11 - i * 2) * u + fl, 0, Math.PI, 0); ctx.fill(); }
      ctx.fillStyle = "#5e3818"; ctx.fillRect(cx - 10 * u, bas - 4 * u, 20 * u, 3 * u); break; }
    case "plante": { ombreD(9 * u); ctx.fillStyle = "#b5603a"; ctx.beginPath(); ctx.moveTo(cx - 8 * u, bas - 12 * u); ctx.lineTo(cx + 8 * u, bas - 12 * u); ctx.lineTo(cx + 6 * u, bas - 2 * u); ctx.lineTo(cx - 6 * u, bas - 2 * u); ctx.fill();
      for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i - 2.5) * .45 + Math.sin(time * 1.5 + i + d.ph) * .06; ctx.fillStyle = i % 2 ? "#3d8a35" : "#55a845"; ctx.save(); ctx.translate(cx, bas - 12 * u); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(9 * u, 0, 9 * u, 3 * u, 0, 0, 7); ctx.fill(); ctx.restore(); } break; }
    case "chaudron": { ombreD(11 * u); ctx.fillStyle = "#2a2a2e"; ctx.beginPath(); ctx.arc(cx, bas - 12 * u, 11 * u, 0, Math.PI); ctx.lineTo(cx - 11 * u, bas - 12 * u); ctx.fill(); ctx.fillRect(cx - 12 * u, bas - 14 * u, 24 * u, 3 * u); ctx.fillStyle = "#5ac85a"; ctx.beginPath(); ctx.ellipse(cx, bas - 13 * u, 10 * u, 3 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#f08a24"; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(cx - 6 * u + i * 6 * u, bas - 1 * u, (2 + Math.sin(time * 10 + i) * .8) * u, 0, 7); ctx.fill(); } break; }
    case "armes": { ctx.save(); ctx.translate(cx, Y + 14 * u); for (const k of [-1, 1]) { ctx.save(); ctx.rotate(k * .6); ctx.fillStyle = "#c8ccd4"; ctx.fillRect(-1.5 * u, -16 * u, 3 * u, 22 * u); ctx.fillStyle = "#8b5e34"; ctx.fillRect(-1.5 * u, 6 * u, 3 * u, 6 * u); ctx.fillStyle = "#d8b04a"; ctx.fillRect(-5 * u, 5 * u, 10 * u, 2 * u); ctx.restore(); } ctx.fillStyle = "#a83a2e"; ctx.beginPath(); ctx.moveTo(-9 * u, -6 * u); ctx.lineTo(9 * u, -6 * u); ctx.lineTo(9 * u, 4 * u); ctx.quadraticCurveTo(0, 14 * u, -9 * u, 4 * u); ctx.fill(); ctx.strokeStyle = "#d8b04a"; ctx.lineWidth = 1.5 * u; ctx.stroke(); ctx.restore();
      for (const k of [-1, 1]) { ctx.fillStyle = "#6a6a72"; ctx.save(); ctx.translate(cx + k * 30 * u, Y + 14 * u); ctx.fillRect(-1 * u, -10 * u, 2 * u, 20 * u); ctx.fillStyle = "#3a3a40"; ctx.beginPath(); ctx.moveTo(0, -10 * u); ctx.lineTo(k * 8 * u, -6 * u); ctx.lineTo(k * 8 * u, -2 * u); ctx.lineTo(0, -4 * u); ctx.fill(); ctx.restore(); } break; }
    case "vitrail": { ctx.fillStyle = "#2a2850"; ctx.beginPath(); ctx.roundRect(cx - 9 * u, Y + 3 * u, 18 * u, 26 * u, [9 * u, 9 * u, 0, 0]); ctx.fill(); const cols = ["#d84a8a", "#4a8ae0", "#e0c04a", "#5ac8a8"]; for (let i = 0; i < 4; i++) { ctx.fillStyle = cols[(i + Math.floor(time)) % 4] + "cc"; ctx.fillRect(cx - 7 * u + (i % 2) * 7 * u, Y + 8 * u + Math.floor(i / 2) * 10 * u, 6.5 * u, 9.5 * u); } ctx.fillStyle = "#f0e0ff"; ctx.beginPath(); ctx.arc(cx, Y + 8 * u, 3 * u, 0, 7); ctx.fill(); break; }
    case "autel": { ctx.fillStyle = "#9f97bf"; ctx.fillRect(X + 4 * u, bas - 18 * u, Wp - 8 * u, 16 * u); ctx.fillStyle = "#cfc9e0"; ctx.fillRect(X + 2 * u, bas - 20 * u, Wp - 4 * u, 4 * u); ctx.fillStyle = "#7a72a0"; ctx.fillRect(X + 4 * u, bas - 4 * u, Wp - 8 * u, 2 * u);
      const pul = .6 + Math.sin(time * 2.5) * .4, cy = bas - 34 * u + Math.sin(time * 1.6) * 3 * u; ctx.fillStyle = `rgba(170,150,255,${.3 * pul})`; ctx.beginPath(); ctx.arc(cx, cy, 16 * u, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.sin(time) * .1); ctx.fillStyle = "#c8b8ff"; ctx.beginPath(); ctx.moveTo(0, -11 * u); ctx.lineTo(6 * u, 0); ctx.lineTo(0, 11 * u); ctx.lineTo(-6 * u, 0); ctx.fill(); ctx.fillStyle = "#ffffffaa"; ctx.beginPath(); ctx.moveTo(0, -11 * u); ctx.lineTo(2 * u, 0); ctx.lineTo(0, 3 * u); ctx.fill(); ctx.restore(); break; }
    case "banc": { ombreD(Wp * .45); ctx.fillStyle = "#5e3818"; ctx.fillRect(X + 4 * u, bas - 10 * u, 3 * u, 9 * u); ctx.fillRect(X + Wp - 7 * u, bas - 10 * u, 3 * u, 9 * u); planche(X + 2 * u, bas - 15 * u, Wp - 4 * u, 6 * u, "#a8743f", "#7a4a26"); planche(X + 2 * u, bas - 26 * u, Wp - 4 * u, 5 * u, "#a8743f", "#7a4a26"); ctx.fillStyle = "#5e3818"; ctx.fillRect(X + 5 * u, bas - 26 * u, 2 * u, 12 * u); ctx.fillRect(X + Wp - 7 * u, bas - 26 * u, 2 * u, 12 * u); break; }
    case "coffre": { const ouvert = S.coffres && S.coffres[d.id]; ombreD(12 * u); ctx.fillStyle = "#8b5e34"; ctx.fillRect(cx - 12 * u, bas - 16 * u, 24 * u, 14 * u); ctx.fillStyle = "#d8b04a"; ctx.fillRect(cx - 12 * u, bas - 16 * u, 2 * u, 14 * u); ctx.fillRect(cx + 10 * u, bas - 16 * u, 2 * u, 14 * u);
      if (ouvert) { ctx.fillStyle = "#3a2210"; ctx.fillRect(cx - 11 * u, bas - 18 * u, 22 * u, 4 * u); ctx.fillStyle = "#a8743f"; ctx.fillRect(cx - 12 * u, bas - 30 * u, 24 * u, 10 * u); }
      else { const br = Math.max(0, Math.sin(time * 3 + d.ph)); ctx.fillStyle = "#a8743f"; ctx.beginPath(); ctx.roundRect(cx - 12 * u, bas - 24 * u, 24 * u, 10 * u, [6 * u, 6 * u, 0, 0]); ctx.fill(); ctx.fillStyle = "#d8b04a"; ctx.fillRect(cx - 12 * u, bas - 17 * u, 24 * u, 2 * u); ctx.fillRect(cx - 2.5 * u, bas - 19 * u, 5 * u, 6 * u); ctx.fillStyle = `rgba(255,240,150,${br * .8})`; ctx.font = `${8 * u}px system-ui`; ctx.textAlign = "center"; ctx.fillText("✦", cx + 10 * u, bas - 26 * u); } break; }
    case "bougie": { const fl = Math.sin(time * 13 + d.ph) * 1.2 * u; ctx.fillStyle = "#8a7a5a"; ctx.fillRect(cx - 1.5 * u, bas - 24 * u, 3 * u, 20 * u); ctx.fillRect(cx - 6 * u, bas - 6 * u, 12 * u, 3 * u); ctx.fillStyle = "#f4ecd8"; ctx.fillRect(cx - 2.5 * u, bas - 30 * u, 5 * u, 7 * u); ctx.fillStyle = "#ffc84a"; ctx.beginPath(); ctx.ellipse(cx, bas - 33 * u, 2 * u, 3.5 * u + fl, 0, 0, 7); ctx.fill(); break; }
    case "lampadaire": { ombreD(7 * u); ctx.fillStyle = "#2e2e34"; ctx.fillRect(cx - 1.5 * u, bas - 44 * u, 3 * u, 41 * u); ctx.fillRect(cx - 5 * u, bas - 5 * u, 10 * u, 3 * u); const on = n > .15; ctx.fillStyle = "#2e2e34"; ctx.beginPath(); ctx.moveTo(cx - 7 * u, bas - 46 * u); ctx.lineTo(cx, bas - 52 * u); ctx.lineTo(cx + 7 * u, bas - 46 * u); ctx.fill(); ctx.fillStyle = on ? "#ffd87a" : "#c8c0a0"; ctx.fillRect(cx - 5 * u, bas - 46 * u, 10 * u, 9 * u); ctx.fillStyle = "#2e2e34"; ctx.fillRect(cx - .6 * u, bas - 46 * u, 1.2 * u, 9 * u); if (on) { ctx.fillStyle = "rgba(255,210,120,.25)"; ctx.beginPath(); ctx.arc(cx, bas - 42 * u, 12 * u, 0, 7); ctx.fill(); } break; }
    case "lanterne": { ctx.fillStyle = "#5e3818"; ctx.fillRect(cx - 1.5 * u, bas - 32 * u, 3 * u, 30 * u); ctx.fillRect(cx - 1.5 * u, bas - 32 * u, 10 * u, 2 * u); const sw = Math.sin(time * 2 + d.ph) * .15; ctx.save(); ctx.translate(cx + 7 * u, bas - 30 * u); ctx.rotate(sw); ctx.strokeStyle = "#2e2e34"; ctx.lineWidth = u; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 4 * u); ctx.stroke(); ctx.fillStyle = n > .15 ? "#ffc860" : "#d8c890"; ctx.fillRect(-3.5 * u, 4 * u, 7 * u, 8 * u); ctx.strokeRect(-3.5 * u, 4 * u, 7 * u, 8 * u); ctx.restore(); break; }
    case "puits": { ctx.fillStyle = "#00000030"; ctx.beginPath(); ctx.ellipse(cx + 3 * u, bas - 4 * u, Wp * .45, 8 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#8a8378"; ctx.beginPath(); ctx.ellipse(cx, bas - 18 * u, 24 * u, 9 * u, 0, 0, 7); ctx.fill(); ctx.fillRect(cx - 24 * u, bas - 18 * u, 48 * u, 14 * u); ctx.fillStyle = "#a89f8f"; for (let i = 0; i < 6; i++) ctx.fillRect(cx - 22 * u + i * 8 * u, bas - 15 * u + (i % 2) * 5 * u, 6 * u, 4 * u); ctx.fillStyle = "#1a2a3a"; ctx.beginPath(); ctx.ellipse(cx, bas - 18 * u, 18 * u, 6 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#3a6a9a"; ctx.beginPath(); ctx.ellipse(cx, bas - 17 * u, 14 * u, 4 * u, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "#6b4423"; ctx.fillRect(cx - 22 * u, bas - 52 * u, 4 * u, 36 * u); ctx.fillRect(cx + 18 * u, bas - 52 * u, 4 * u, 36 * u); ctx.fillStyle = "#a8463a"; ctx.beginPath(); ctx.moveTo(cx - 28 * u, bas - 48 * u); ctx.lineTo(cx, bas - 62 * u); ctx.lineTo(cx + 28 * u, bas - 48 * u); ctx.fill(); ctx.fillStyle = "#5e3818"; ctx.fillRect(cx - 18 * u, bas - 40 * u, 36 * u, 2 * u); ctx.fillStyle = "#8b5e34"; ctx.fillRect(cx - 3 * u, bas - 36 * u + Math.sin(time) * u, 6 * u, 6 * u); break; }
    case "panneau": { ombreD(7 * u); ctx.fillStyle = "#6b4423"; ctx.fillRect(cx - 1.5 * u, bas - 26 * u, 3 * u, 24 * u); ctx.fillStyle = "#a8743f"; ctx.beginPath(); ctx.moveTo(cx - 12 * u, bas - 28 * u); ctx.lineTo(cx + 9 * u, bas - 28 * u); ctx.lineTo(cx + 13 * u, bas - 23 * u); ctx.lineTo(cx + 9 * u, bas - 18 * u); ctx.lineTo(cx - 12 * u, bas - 18 * u); ctx.fill(); ctx.fillStyle = "#5e3818"; ctx.fillRect(cx - 9 * u, bas - 24 * u, 14 * u, 1.2 * u); ctx.fillRect(cx - 9 * u, bas - 21.5 * u, 10 * u, 1.2 * u); break; }
    case "etal": { ombreD(Wp * .45); ctx.fillStyle = "#6b4423"; ctx.fillRect(X + 3 * u, bas - 38 * u, 3 * u, 36 * u); ctx.fillRect(X + Wp - 6 * u, bas - 38 * u, 3 * u, 36 * u); planche(X + 1 * u, bas - 16 * u, Wp - 2 * u, 14 * u, "#a8743f", "#7a4a26");
      ctx.font = `${10 * u}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; const fr2 = d.fruits ? ["🍎", "🍐", "🍇", "🥕", "🍎"] : ["🧀", "🍞", "🥖", "🧀", "🍞"]; for (let i = 0; i < 5; i++) ctx.fillText(fr2[i], X + 7 * u + i * (Wp - 14 * u) / 4, bas - 18 * u);
      for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? "#f5f0e6" : (d.c || "#d84a4a"); ctx.beginPath(); ctx.moveTo(X + i * Wp / 6, bas - 42 * u); ctx.lineTo(X + (i + 1) * Wp / 6, bas - 42 * u); ctx.lineTo(X + (i + 1) * Wp / 6, bas - 34 * u); ctx.arc(X + (i + .5) * Wp / 6, bas - 34 * u, Wp / 12, 0, Math.PI); ctx.fill(); } break; }
    case "statue": { ombreD(12 * u); ctx.fillStyle = "#8a8378"; ctx.fillRect(cx - 12 * u, bas - 14 * u, 24 * u, 12 * u); ctx.fillStyle = "#a89f8f"; ctx.fillRect(cx - 14 * u, bas - 16 * u, 28 * u, 4 * u); ctx.fillStyle = "#b8b0a0";
      ctx.fillRect(cx - 5 * u, bas - 44 * u, 10 * u, 28 * u); ctx.beginPath(); ctx.arc(cx, bas - 50 * u, 6 * u, 0, 7); ctx.fill(); ctx.fillRect(cx + 5 * u, bas - 42 * u, 3 * u, 12 * u); ctx.fillStyle = "#c8c0b0"; ctx.fillRect(cx + 7 * u, bas - 62 * u, 2.5 * u, 24 * u); ctx.fillRect(cx + 3 * u, bas - 40 * u, 10 * u, 2 * u); ctx.fillStyle = "#9a9284"; ctx.beginPath(); ctx.moveTo(cx - 5 * u, bas - 42 * u); ctx.lineTo(cx - 12 * u, bas - 18 * u); ctx.lineTo(cx - 3 * u, bas - 18 * u); ctx.fill(); break; }
    case "buisson": { ombreD(12 * u); const sw = Math.sin(time * 1.3 + d.ph) * .6 * u; ctx.fillStyle = "#2e6b2a"; ctx.beginPath(); ctx.arc(cx - 6 * u + sw, bas - 10 * u, 8 * u, 0, 7); ctx.arc(cx + 6 * u + sw, bas - 10 * u, 8 * u, 0, 7); ctx.arc(cx + sw, bas - 16 * u, 9 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#3d8a35"; ctx.beginPath(); ctx.arc(cx - 3 * u + sw, bas - 17 * u, 5 * u, 0, 7); ctx.fill(); if (d.ph % 2) { ctx.fillStyle = "#4a6ad8"; for (const [a, b2] of [[-6, -12], [4, -9], [1, -19]]) { ctx.beginPath(); ctx.arc(cx + a * u + sw, bas + b2 * u, 1.8 * u, 0, 7); ctx.fill(); } } break; }
    case "souche": { ombreD(10 * u); ctx.fillStyle = "#6b4423"; ctx.fillRect(cx - 9 * u, bas - 14 * u, 18 * u, 12 * u); ctx.fillStyle = "#c8a070"; ctx.beginPath(); ctx.ellipse(cx, bas - 14 * u, 9 * u, 4 * u, 0, 0, 7); ctx.fill(); ctx.strokeStyle = "#8b5e34"; ctx.lineWidth = u; ctx.beginPath(); ctx.ellipse(cx, bas - 14 * u, 5 * u, 2 * u, 0, 0, 7); ctx.stroke(); if (d.ph % 3 === 0) { ctx.fillStyle = "#d84a4a"; ctx.beginPath(); ctx.arc(cx + 9 * u, bas - 5 * u, 3 * u, Math.PI, 0); ctx.fill(); ctx.fillStyle = "#fff"; ctx.fillRect(cx + 8 * u, bas - 5 * u, 2 * u, 3 * u); } break; }
    case "rondins": { ombreD(Wp * .45); for (const [ox, oy] of [[-10, 0], [0, 0], [10, 0], [-5, -8], [5, -8], [0, -16]]) { const x = cx + ox * u, y = bas - 8 * u + oy * u; ctx.fillStyle = "#6b4423"; ctx.beginPath(); ctx.arc(x, y, 5.5 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#c8a070"; ctx.beginPath(); ctx.arc(x, y, 4 * u, 0, 7); ctx.fill(); ctx.strokeStyle = "#8b5e34"; ctx.lineWidth = .8 * u; ctx.beginPath(); ctx.arc(x, y, 2 * u, 0, 7); ctx.stroke(); } break; }
    case "foin": { ombreD(12 * u); ctx.fillStyle = "#d8b04a"; ctx.beginPath(); ctx.roundRect(cx - 12 * u, bas - 20 * u, 24 * u, 18 * u, 4 * u); ctx.fill(); ctx.strokeStyle = "#b8902e"; ctx.lineWidth = u; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(cx - 10 * u, bas - 17 * u + i * 3.5 * u); ctx.lineTo(cx + 10 * u, bas - 17 * u + i * 3.5 * u + Math.sin(i) * u); ctx.stroke(); } ctx.fillStyle = "#8a5e34"; ctx.fillRect(cx - 5 * u, bas - 20 * u, 2 * u, 18 * u); ctx.fillRect(cx + 3 * u, bas - 20 * u, 2 * u, 18 * u); break; }
    case "epouvantail": { const sw = Math.sin(time * 1.5 + d.ph) * .08; ctx.save(); ctx.translate(cx, bas - 2 * u); ctx.rotate(sw); ctx.fillStyle = "#6b4423"; ctx.fillRect(-1.5 * u, -40 * u, 3 * u, 40 * u); ctx.fillRect(-14 * u, -30 * u, 28 * u, 3 * u); ctx.fillStyle = "#4a6ad8"; ctx.fillRect(-8 * u, -30 * u, 16 * u, 14 * u); ctx.fillStyle = "#d8b04a"; ctx.fillRect(-15 * u, -30 * u, 3 * u, 6 * u); ctx.fillRect(12 * u, -30 * u, 3 * u, 6 * u); ctx.fillStyle = "#e8d8b0"; ctx.beginPath(); ctx.arc(0, -36 * u, 6 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#222"; ctx.fillRect(-3 * u, -37 * u, 1.6 * u, 1.6 * u); ctx.fillRect(1.6 * u, -37 * u, 1.6 * u, 1.6 * u); ctx.fillStyle = "#8a5e34"; ctx.beginPath(); ctx.ellipse(0, -41 * u, 10 * u, 2.5 * u, 0, 0, 7); ctx.fill(); ctx.fillRect(-5 * u, -48 * u, 10 * u, 7 * u); ctx.restore(); break; }
    case "pot_fleurs": { ombreD(8 * u); ctx.fillStyle = "#b5603a"; ctx.beginPath(); ctx.moveTo(cx - 8 * u, bas - 12 * u); ctx.lineTo(cx + 8 * u, bas - 12 * u); ctx.lineTo(cx + 6 * u, bas - 2 * u); ctx.lineTo(cx - 6 * u, bas - 2 * u); ctx.fill(); ctx.fillStyle = "#3d8a35"; ctx.beginPath(); ctx.arc(cx, bas - 14 * u, 7 * u, 0, 7); ctx.fill(); for (let i = 0; i < 5; i++) { const a = i * 1.256 + Math.sin(time * 1.5 + d.ph) * .1; ctx.fillStyle = ["#e86a8a", "#f2d64b", "#ffffff", "#9b7bf0", "#e86a8a"][(i + d.ph) % 5]; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 5 * u, bas - 16 * u + Math.sin(a) * 4 * u, 2.4 * u, 0, 7); ctx.fill(); } break; }
    case "champi_lum": { const pul = .6 + Math.sin(time * 2 + d.ph) * .4; for (const [ox, sc] of [[-6, .8], [3, 1.1], [9, .6]]) { const x = cx + ox * u, s2 = sc * u; ctx.fillStyle = "#e8e0d0"; ctx.fillRect(x - 1.5 * s2, bas - 10 * s2, 3 * s2, 8 * s2); ctx.fillStyle = `rgba(110,230,255,${.6 + .4 * pul})`; ctx.beginPath(); ctx.ellipse(x, bas - 10 * s2, 6 * s2, 4 * s2, 0, Math.PI, 0); ctx.fill(); ctx.fillStyle = `rgba(110,230,255,${.18 * pul})`; ctx.beginPath(); ctx.arc(x, bas - 10 * s2, 10 * s2, 0, 7); ctx.fill(); } break; }
    case "pilier": { ombreD(10 * u); ctx.fillStyle = "#8a8378"; const h2 = d.casse ? 22 : 46; ctx.fillRect(cx - 8 * u, bas - h2 * u, 16 * u, h2 * u - 2 * u); ctx.fillStyle = "#a89f8f"; ctx.fillRect(cx - 10 * u, bas - 6 * u, 20 * u, 4 * u); ctx.fillStyle = "#6e675c"; for (let i = -1; i <= 1; i++) ctx.fillRect(cx + i * 5 * u - .6 * u, bas - (h2 - 2) * u, 1.2 * u, (h2 - 8) * u);
      if (d.casse) { ctx.fillStyle = "#8a8378"; ctx.beginPath(); ctx.moveTo(cx - 8 * u, bas - 22 * u); ctx.lineTo(cx - 2 * u, bas - 27 * u); ctx.lineTo(cx + 3 * u, bas - 22 * u); ctx.lineTo(cx + 8 * u, bas - 25 * u); ctx.lineTo(cx + 8 * u, bas - 22 * u); ctx.fill(); } else { ctx.fillStyle = "#a89f8f"; ctx.fillRect(cx - 10 * u, bas - 48 * u, 20 * u, 4 * u); }
      ctx.fillStyle = "#4a8a3a"; ctx.beginPath(); ctx.ellipse(cx - 4 * u, bas - 12 * u, 5 * u, 3 * u, .4, 0, 7); ctx.fill(); break; }
    case "vache": { ombreD(18 * u, .3); const bo = Math.sin(time * 1.2 + d.ph); ctx.save(); ctx.translate(cx, bas - 4 * u); if (d.ph % 2) ctx.scale(-1, 1);
      ctx.fillStyle = "#f4f0e8"; ctx.fillRect(-14 * u, -8 * u, 4 * u, 9 * u); ctx.fillRect(8 * u, -8 * u, 4 * u, 9 * u); ctx.beginPath(); ctx.roundRect(-17 * u, -22 * u, 32 * u, 16 * u, 6 * u); ctx.fill(); ctx.fillStyle = "#2a2a2a"; ctx.beginPath(); ctx.ellipse(-6 * u, -16 * u, 5 * u, 4 * u, 0, 0, 7); ctx.ellipse(6 * u, -12 * u, 4 * u, 3 * u, 0, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(15 * u, -18 * u + (bo > .7 ? 4 * u : 0)); ctx.fillStyle = "#f4f0e8"; ctx.beginPath(); ctx.roundRect(-2 * u, -6 * u, 11 * u, 11 * u, 3 * u); ctx.fill(); ctx.fillStyle = "#f0a0a0"; ctx.fillRect(3 * u, 1 * u, 6 * u, 4 * u); ctx.fillStyle = "#222"; ctx.fillRect(4 * u, -3 * u, 1.6 * u, 1.6 * u); ctx.fillStyle = "#d8c8a0"; ctx.fillRect(0, -9 * u, 2 * u, 4 * u); ctx.fillRect(6 * u, -9 * u, 2 * u, 4 * u); ctx.restore();
      ctx.strokeStyle = "#f4f0e8"; ctx.lineWidth = 1.5 * u; ctx.beginPath(); ctx.moveTo(-17 * u, -18 * u); ctx.quadraticCurveTo(-22 * u, -12 * u + Math.sin(time * 4 + d.ph) * 3 * u, -20 * u, -6 * u); ctx.stroke(); ctx.restore(); break; }
  }
}

// ---------------------------------------------------------------- PERSONNAGES
function ombre(x, y, r) { ctx.fillStyle = "#0000004d"; ctx.beginPath(); ctx.ellipse(x, y, r, r * .35, 0, 0, 7); ctx.fill(); }
function perso(x, y, L, dir, phase, moving, time, taille = 1) {
  const u = TS / 32 * taille; y += (1 - taille) * 10 * TS / 32;
  const peau = L.peau || "#f1c79b", ch = L.cheveux || "#5a3a1a", corps = L.corps || "#888";
  const mv = moving ? Math.sin(phase) : 0, bob = moving ? Math.abs(Math.sin(phase)) * 1.6 * u : Math.sin(time * 2.2 + x * .05) * .5 * u;
  const side = dir === 1 || dir === 2, fl = dir === 1 ? -1 : 1;
  ombre(x, y + 9 * u, 8.5 * u);
  if (L.cape) { ctx.fillStyle = L.cape; ctx.beginPath(); ctx.moveTo(x - 6 * u, y - 6 * u - bob); ctx.lineTo(x + 6 * u, y - 6 * u - bob); ctx.lineTo(x + (7 + (dir === 3 ? 0 : mv)) * u, y + 6 * u); ctx.lineTo(x - (7 - mv) * u, y + 6 * u); ctx.fill(); }
  ctx.fillStyle = L.jambes || "#3a2a1a";
  if (side) { ctx.fillRect(x - 3 * u + mv * 3 * u * fl * .6, y + 1 * u, 4 * u, 8 * u); ctx.fillRect(x - 1 * u - mv * 3 * u * fl * .6, y + 1 * u, 4 * u, 8 * u); }
  else { ctx.fillRect(x - 5 * u, y + 1 * u - Math.max(0, mv) * 2 * u, 4 * u, 8 * u); ctx.fillRect(x + 1 * u, y + 1 * u - Math.max(0, -mv) * 2 * u, 4 * u, 8 * u); }
  ctx.fillStyle = "#2a1a10"; if (!side) { ctx.fillRect(x - 5.5 * u, y + 7.5 * u - Math.max(0, mv) * 2 * u, 5 * u, 2 * u); ctx.fillRect(x + .5 * u, y + 7.5 * u - Math.max(0, -mv) * 2 * u, 5 * u, 2 * u); }
  const bras = (bx, sw) => { ctx.save(); ctx.translate(bx, y - 5.5 * u - bob); ctx.rotate(sw); ctx.fillStyle = corps; ctx.beginPath(); ctx.roundRect(-1.8 * u, 0, 3.6 * u, 8.5 * u, 1.8 * u); ctx.fill(); ctx.fillStyle = "#0002"; ctx.fillRect(-1.8 * u, 0, 1.2 * u, 8 * u); ctx.fillStyle = peau; ctx.beginPath(); ctx.arc(0, 8.8 * u, 1.9 * u, 0, 7); ctx.fill(); ctx.restore(); };
  if (!side) { bras(x - 7.3 * u, mv * .5); bras(x + 7.3 * u, -mv * .5); } else bras(x - fl * 1.5 * u, -mv * .7);
  ctx.fillStyle = corps; ctx.beginPath(); ctx.roundRect(x - 6.5 * u, y - 7 * u - bob, 13 * u, 11 * u, 3 * u); ctx.fill();
  ctx.fillStyle = "#ffffff22"; ctx.fillRect(x - 6.5 * u, y - 7 * u - bob, 13 * u, 2 * u);
  ctx.fillStyle = "#3a2a1a"; ctx.fillRect(x - 6.5 * u, y + .5 * u - bob, 13 * u, 1.8 * u); ctx.fillStyle = "#d8b04a"; ctx.fillRect(x - 1 * u, y + .5 * u - bob, 2 * u, 1.8 * u);
  if (L.tablier && dir !== 3) { ctx.fillStyle = L.tablier; ctx.fillRect(x - 4.5 * u, y - 4 * u - bob, 9 * u, 10 * u); }
  if (side) bras(x + fl * 1.5 * u, mv * .7);
  const hy = y - 12.5 * u - bob, ox = side ? fl * 2.5 * u : 0;
  ctx.fillStyle = peau; ctx.beginPath(); ctx.arc(x, hy, 6.5 * u, 0, 7); ctx.fill();
  ctx.fillStyle = "#e8a8a0"; if (dir === 0) { ctx.beginPath(); ctx.arc(x - 3.8 * u, hy + 2 * u, 1.3 * u, 0, 7); ctx.arc(x + 3.8 * u, hy + 2 * u, 1.3 * u, 0, 7); ctx.fill(); }
  ctx.fillStyle = ch; ctx.beginPath(); ctx.arc(x, hy - 1.5 * u, 6.7 * u, Math.PI, 0); ctx.fill();
  if (dir === 3) { ctx.beginPath(); ctx.arc(x, hy, 6.7 * u, 0, 7); ctx.fill(); }
  else if (side) { ctx.beginPath(); ctx.arc(x - fl * 3.5 * u, hy - .5 * u, 4.5 * u, 0, 7); ctx.fill(); }
  if (dir !== 3) {
    const cl = ((time + x * .013) % 4) < .13; ctx.fillStyle = "#222";
    if (cl) { ctx.fillRect(x - 3 * u + ox, hy + .3 * u, 2 * u, .8 * u); ctx.fillRect(x + 1.2 * u + ox, hy + .3 * u, 2 * u, .8 * u); }
    else { ctx.fillRect(x - 3 * u + ox, hy - .8 * u, 1.7 * u, 2.4 * u); ctx.fillRect(x + 1.4 * u + ox, hy - .8 * u, 1.7 * u, 2.4 * u); ctx.fillStyle = "#fff"; ctx.fillRect(x - 2.6 * u + ox, hy - .6 * u, .7 * u, .7 * u); ctx.fillRect(x + 1.8 * u + ox, hy - .6 * u, .7 * u, .7 * u); }
    if (L.barbe) { ctx.fillStyle = L.barbe; ctx.beginPath(); ctx.arc(x + ox * .5, hy + 2.5 * u, 5 * u, 0, Math.PI); ctx.fill(); }
  }
  const C = L.chapeauC || "#555";
  switch (L.chapeau) {
    case "mage": ctx.fillStyle = C; ctx.beginPath(); ctx.ellipse(x, hy - 4 * u, 10 * u, 2.6 * u, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(x - 6 * u, hy - 4.5 * u); ctx.quadraticCurveTo(x + fl * 2 * u, hy - 14 * u, x + fl * 5 * u + Math.sin(time * 2) * u, hy - 19 * u); ctx.lineTo(x + 6 * u, hy - 4.5 * u); ctx.fill(); ctx.fillStyle = "#f5d142"; ctx.beginPath(); ctx.arc(x, hy - 9 * u, 1.4 * u, 0, 7); ctx.fill(); break;
    case "casque": ctx.fillStyle = "#9aa0aa"; ctx.beginPath(); ctx.arc(x, hy - 1 * u, 7.3 * u, Math.PI, 0); ctx.fill(); ctx.fillRect(x - 7.3 * u, hy - 1.5 * u, 14.6 * u, 2.2 * u); ctx.fillStyle = "#c8ccd4"; ctx.fillRect(x - 3 * u, hy - 8 * u, 2 * u, 6 * u); if (dir === 0) { ctx.fillStyle = "#7a808a"; ctx.fillRect(x - .9 * u, hy - 1 * u, 1.8 * u, 4 * u); } ctx.fillStyle = "#c0453a"; ctx.beginPath(); ctx.ellipse(x, hy - 9 * u, 1.6 * u, 3 * u, 0, 0, 7); ctx.fill(); break;
    case "capuche": ctx.fillStyle = C; ctx.beginPath(); ctx.arc(x, hy - .5 * u, 7.6 * u, Math.PI * .92, Math.PI * 2.08); ctx.fill(); if (dir === 3) { ctx.beginPath(); ctx.arc(x, hy, 7.6 * u, 0, 7); ctx.fill(); } else { ctx.fillRect(x - 7.6 * u, hy - 1 * u, 2.2 * u, 7 * u); ctx.fillRect(x + 5.4 * u, hy - 1 * u, 2.2 * u, 7 * u); } break;
    case "voile": ctx.fillStyle = C; ctx.beginPath(); ctx.arc(x, hy - .5 * u, 7.8 * u, Math.PI, 0); ctx.lineTo(x + 8.5 * u, hy + 9 * u); ctx.lineTo(x + 5.5 * u, hy + 9 * u); ctx.lineTo(x + 5.5 * u, hy); ctx.lineTo(x - 5.5 * u, hy); ctx.lineTo(x - 5.5 * u, hy + 9 * u); ctx.lineTo(x - 8.5 * u, hy + 9 * u); ctx.fill(); if (dir === 3) { ctx.beginPath(); ctx.arc(x, hy, 7.8 * u, 0, 7); ctx.fill(); } break;
    case "coiffe": ctx.fillStyle = "#fff"; ctx.fillRect(x - 5 * u, hy - 9 * u, 10 * u, 4.5 * u); ctx.fillStyle = "#d83a3a"; ctx.fillRect(x - .8 * u, hy - 8.5 * u, 1.6 * u, 3.5 * u); ctx.fillRect(x - 1.8 * u, hy - 7.5 * u, 3.6 * u, 1.5 * u); break;
    case "bandeau": ctx.fillStyle = C; ctx.fillRect(x - 6.7 * u, hy - 4.5 * u, 13.4 * u, 2.4 * u); ctx.beginPath(); ctx.moveTo(x - fl * 6 * u, hy - 4 * u); ctx.lineTo(x - fl * (11 * u), hy - 2 * u + Math.sin(time * 6) * u); ctx.lineTo(x - fl * 10 * u, hy); ctx.fill(); break;
    case "paille": ctx.fillStyle = C; ctx.beginPath(); ctx.ellipse(x, hy - 4 * u, 11 * u, 3 * u, 0, 0, 7); ctx.fill(); ctx.fillRect(x - 5 * u, hy - 9 * u, 10 * u, 5 * u); ctx.fillStyle = "#c0453a"; ctx.fillRect(x - 5 * u, hy - 5.5 * u, 10 * u, 1.5 * u); break;
    case "bonnet": ctx.fillStyle = C; ctx.beginPath(); ctx.arc(x, hy - 2 * u, 7 * u, Math.PI, 0); ctx.lineTo(x + fl * 9 * u, hy - 12 * u + Math.sin(time * 2) * u); ctx.fill(); ctx.fillStyle = "#fff"; ctx.fillRect(x - 7.2 * u, hy - 3.5 * u, 14.4 * u, 2.6 * u); ctx.beginPath(); ctx.arc(x + fl * 9 * u, hy - 12 * u + Math.sin(time * 2) * u, 2.2 * u, 0, 7); ctx.fill(); break;
    case "turban": ctx.fillStyle = C; ctx.beginPath(); ctx.ellipse(x, hy - 4.5 * u, 8 * u, 5 * u, 0, Math.PI, 0); ctx.fill(); ctx.fillRect(x - 8 * u, hy - 5 * u, 16 * u, 2.5 * u); ctx.fillStyle = "#0002"; ctx.fillRect(x - 7 * u, hy - 7.5 * u, 14 * u, 1.2 * u); ctx.fillStyle = "#e0c040"; ctx.beginPath(); ctx.arc(x, hy - 6 * u, 1.5 * u, 0, 7); ctx.fill(); break;
    case "chapeau": ctx.fillStyle = C; ctx.beginPath(); ctx.ellipse(x, hy - 4 * u, 9.5 * u, 2.4 * u, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.roundRect(x - 5 * u, hy - 11 * u, 10 * u, 7 * u, 2 * u); ctx.fill(); break;
    case "plume": ctx.fillStyle = C; ctx.beginPath(); ctx.ellipse(x - fl * u, hy - 5 * u, 7.5 * u, 3.2 * u, -.15 * fl, 0, 7); ctx.fill(); ctx.strokeStyle = "#f0f0f0"; ctx.lineWidth = 1.8 * u; ctx.beginPath(); ctx.moveTo(x + 3 * u, hy - 6 * u); ctx.quadraticCurveTo(x + 9 * u, hy - 12 * u + Math.sin(time * 3) * u, x + 12 * u, hy - 15 * u); ctx.stroke(); break;
  }
}
const LOOK_CLASSE = {
  guerrier: { corps: "#c0453a", chapeau: "casque", cape: "#7a2a24" },
  mage: { corps: "#6a4fd0", chapeau: "mage", chapeauC: "#4a33a8", cheveux: "#c8c8d8" },
  archer: { corps: "#3f9a4b", chapeau: "capuche", chapeauC: "#2f7a3b" },
  voleur: { corps: "#444a5a", chapeau: "bandeau", chapeauC: "#a83a3a", cape: "#2a2d38" },
  pretre: { corps: "#e8dcb8", chapeau: "capuche", chapeauC: "#d8b54a", cheveux: "#d8a040" },
};
function dessinerJoueur(x, y, time) {
  const u0 = TS / 32;
  if (P.etat === "roulade") { const k = P.et / P.ed; ctx.save(); ctx.globalAlpha = .25; ctx.translate(x - P.rx * 10 * u0, y - P.ry * 6 * u0); ctx.scale(1, .9); dessinerJoueur2(0, 0, time); ctx.restore(); ctx.save(); ctx.translate(x, y - 7 * u0); ctx.rotate(k * Math.PI * 2 * (P.rx < 0 ? -1 : 1)); ctx.scale(1, .85); dessinerJoueur2(0, 7 * u0, time); ctx.restore(); return; }
  if (P.etat === "ko") { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 2 * Math.min(1, (P.et += .016) * 3)); dessinerJoueur2(0, 0, time); ctx.restore(); return; }
  if (P.invuln > 0 && P.etat !== "touche" && Math.floor(P.invuln * 10) % 2) return;
  dessinerJoueur2(x, y, time);
  if (P.etat === "touche") { ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = .5 * (1 - P.et / P.ed); ctx.fillStyle = "#ff3a2a"; ctx.beginPath(); ctx.ellipse(x, y - 8 * u0, 10 * u0, 14 * u0, 0, 0, 7); ctx.fill(); ctx.restore(); }
  dessinerEffetsJoueur(x, y, time);
}
function dessinerJoueur2(x, y, time) {
  const u = TS / 32, mv = P.moving ? Math.sin(P.anim) : 0, side = P.dir === 1 || P.dir === 2;
  const arme = () => { ctx.save(); ctx.translate(x + (P.dir === 1 ? -8.5 : 8.5) * u, y - 1 * u - Math.abs(mv) * u); ctx.rotate(side ? mv * .3 : 0);
    if (S.classe === "mage") { ctx.fillStyle = "#8b5e34"; ctx.fillRect(-1 * u, -13 * u, 2 * u, 18 * u); ctx.fillStyle = `rgba(123,224,255,${.35 + Math.sin(time * 4) * .15})`; ctx.beginPath(); ctx.arc(0, -15 * u, 5 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#7be0ff"; ctx.beginPath(); ctx.arc(0, -15 * u, 2.8 * u, 0, 7); ctx.fill(); }
    else if (S.classe === "archer") { ctx.strokeStyle = "#8b5e34"; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(0, -2 * u, 9 * u, -1.25, 1.25); ctx.stroke(); ctx.strokeStyle = "#ddd"; ctx.lineWidth = .6 * u; ctx.beginPath(); ctx.moveTo(Math.cos(-1.25) * 9 * u, -2 * u + Math.sin(-1.25) * 9 * u); ctx.lineTo(Math.cos(1.25) * 9 * u, -2 * u + Math.sin(1.25) * 9 * u); ctx.stroke(); }
    else if (S.classe === "pretre") { ctx.fillStyle = "#8b5e34"; ctx.fillRect(-1 * u, -8 * u, 2 * u, 13 * u); ctx.fillStyle = "#e0c060"; ctx.beginPath(); ctx.roundRect(-3.5 * u, -13 * u, 7 * u, 6 * u, 2 * u); ctx.fill(); }
    else if (S.classe === "voleur") { ctx.fillStyle = "#ddd"; ctx.fillRect(-1 * u, -8 * u, 2 * u, 8 * u); ctx.fillStyle = "#5a3a1e"; ctx.fillRect(-2.5 * u, 0, 5 * u, 1.5 * u); }
    else { ctx.fillStyle = "#dfe3ea"; ctx.fillRect(-1.2 * u, -13 * u, 2.5 * u, 13 * u); ctx.fillStyle = "#d8b04a"; ctx.fillRect(-3.5 * u, 0, 7 * u, 2 * u); ctx.fillStyle = "#8b5e34"; ctx.fillRect(-1 * u, 2 * u, 2 * u, 4 * u); }
    ctx.restore(); };
  if (P.dir === 3) arme();
  if (S.classe === "guerrier" && P.dir !== 3) { /* bouclier dans le dos si de face */ }
  perso(x, y, LOOK_CLASSE[S.classe] || { corps: "#7a6a4a", cheveux: "#5a3a1a", jambes: "#4a3a2a" }, P.dir, P.anim, P.moving, time);
  if (P.dir !== 3) arme();
  if (S.classe === "guerrier") { const bx = P.dir === 2 ? x - 6 * u : P.dir === 1 ? x + 6 * u : x - 9 * u; ctx.fillStyle = "#8b5e34"; ctx.beginPath(); ctx.moveTo(bx - 4 * u, y - 7 * u); ctx.lineTo(bx + 4 * u, y - 7 * u); ctx.lineTo(bx + 4 * u, y - 1 * u); ctx.quadraticCurveTo(bx, y + 4 * u, bx - 4 * u, y - 1 * u); ctx.fill(); ctx.strokeStyle = "#c8ccd4"; ctx.lineWidth = 1.2 * u; ctx.stroke(); }
}
function bulle(x, y, txt, col = "#fff") { const u = TS / 32; ctx.font = `bold ${Math.max(10, 9 * u)}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; const w = ctx.measureText(txt).width + 10; ctx.fillStyle = "#000b"; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 7 * u, w, 13 * u, 4 * u); ctx.fill(); ctx.fillStyle = col; ctx.fillText(txt, x, y); }
function dessinerPnj(p, x, y, time) {
  const u = TS / 32;
  if (pnjCache(p)) return;
  const d = Math.hypot(p.x - P.x, p.y - P.y);
  if (p.role === "feu") {
    for (let i = 0; i < 4; i++) { const fl = Math.sin(time * 13 + i * 1.9) * 3 * u; ctx.fillStyle = ["#e0401a", "#f08a24", "#ffc84a", "#fff4b0"][i]; ctx.beginPath(); ctx.moveTo(x - (10 - i * 2) * u, y - 10 * u); ctx.quadraticCurveTo(x - (6 - i) * u + Math.sin(time * 9 + i) * 2 * u, y - (24 - i * 3) * u + fl, x + Math.sin(time * 7 + i) * 2 * u, y - (34 - i * 5) * u + fl); ctx.quadraticCurveTo(x + (6 - i) * u, y - (22 - i * 3) * u, x + (10 - i * 2) * u, y - 10 * u); ctx.fill(); }
    return;
  }
  if (!p.objet) {
    let dir = p.moving ? p.dir : 0;
    if (!p.moving && d < 3.5) { const dx = P.x - p.x, dy = P.y - p.y; dir = Math.abs(dx) > Math.abs(dy) * 1.2 ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0); }
    if (p.forme) dessinerAnimal(p.forme, x, y, time, p.anim || 0, !!p.moving, dir === 1 ? -1 : 1);
    else perso(x, y, p.look || { corps: "#888" }, dir, p.anim || 0, !!p.moving, time + p.ox, p.taille || 1);
  }
  const e = etatPnj(p);
  if (e) bulle(x, y - (p.objet ? 20 : 28) * u + Math.sin(time * 4) * 2 * u, e, e === "⭐" ? "#ffd76a" : e === "✅" ? "#8fe39a" : "#ffd76a");
  else if (d < 3) bulle(x, y - (p.objet ? 20 : 28) * u, p.objet ? p.nom : p.court || p.nom.split(" ")[0]);
}
// Animaux et êtres étranges (chien, hibou, lapin blanc, fantôme)
function dessinerAnimal(k, x, y, time, anim, mv, f) {
  const u = TS / 32; ctx.save(); ctx.translate(x, y); ctx.scale(f, 1);
  if (k === "chien") { ombre(0, 6 * u, 8 * u); const pa = mv ? Math.sin(anim) * 2 * u : 0; ctx.fillStyle = "#c08a4a"; ctx.fillRect(-7 * u + pa, 1 * u, 3 * u, 6 * u); ctx.fillRect(4 * u - pa, 1 * u, 3 * u, 6 * u); ctx.beginPath(); ctx.ellipse(0, 0, 9 * u, 5 * u, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(8 * u, -5 * u, 5 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#8a5a2a"; ctx.beginPath(); ctx.ellipse(6 * u, -9 * u, 2 * u, 4 * u, -.4, 0, 7); ctx.fill(); ctx.fillStyle = "#222"; ctx.fillRect(9 * u, -6 * u, 1.5 * u, 1.5 * u); ctx.beginPath(); ctx.arc(13 * u, -4 * u, 1.3 * u, 0, 7); ctx.fill(); ctx.strokeStyle = "#c08a4a"; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(-8 * u, -2 * u); ctx.lineTo(-12 * u, -7 * u + Math.sin(time * 12) * 2 * u); ctx.stroke(); }
  else if (k === "hibou") { const fl = Math.sin(time * 2) * u; ctx.fillStyle = "#6b4423"; ctx.fillRect(-8 * u, 6 * u, 16 * u, 3 * u); ctx.fillStyle = "#8a6a4a"; ctx.beginPath(); ctx.ellipse(0, -4 * u + fl, 8 * u, 10 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#d8c8a8"; ctx.beginPath(); ctx.ellipse(0, -1 * u + fl, 5 * u, 6 * u, 0, 0, 7); ctx.fill(); for (const s of [-1, 1]) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(s * 3.5 * u, -8 * u + fl, 3 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#f0a020"; ctx.beginPath(); ctx.arc(s * 3.5 * u, -8 * u + fl, 1.8 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#111"; ctx.beginPath(); ctx.arc(s * 3.5 * u, -8 * u + fl, .9 * u, 0, 7); ctx.fill(); } ctx.fillStyle = "#f0a020"; ctx.beginPath(); ctx.moveTo(-1 * u, -5 * u + fl); ctx.lineTo(1 * u, -5 * u + fl); ctx.lineTo(0, -3 * u + fl); ctx.fill(); ctx.fillStyle = "#1a1a1a"; ctx.fillRect(-5 * u, -18 * u + fl, 10 * u, 2 * u); ctx.fillRect(-3 * u, -24 * u + fl, 6 * u, 6 * u); }
  else if (k === "lapin" || k === "lapin_blanc") { ombre(0, 5 * u, 6 * u); const s = mv ? Math.abs(Math.sin(anim)) * 3 * u : 0; ctx.fillStyle = "#f6f6f6"; ctx.beginPath(); ctx.ellipse(0, 1 * u - s, 7 * u, 5 * u, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(6 * u, -4 * u - s, 4 * u, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(5 * u, -11 * u - s, 1.6 * u, 5 * u, -.2, 0, 7); ctx.ellipse(8 * u, -11 * u - s, 1.6 * u, 5 * u, .3, 0, 7); ctx.fill(); ctx.fillStyle = "#e02a3a"; ctx.fillRect(7 * u, -5 * u - s, 1.6 * u, 1.6 * u); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-7 * u, 0 - s, 2.4 * u, 0, 7); ctx.fill(); ctx.fillStyle = `rgba(220,220,255,${.25 + Math.sin(time * 3) * .15})`; ctx.beginPath(); ctx.arc(0, -3 * u, 14 * u, 0, 7); ctx.fill(); }
  else if (k === "fantome") { const fl = Math.sin(time * 1.6) * 3 * u; ctx.globalAlpha = .55 + Math.sin(time * 2.3) * .2; ctx.fillStyle = "#dfe4ff"; ctx.beginPath(); ctx.arc(0, -10 * u + fl, 8 * u, Math.PI, 0); ctx.lineTo(8 * u, 6 * u + fl); for (let i = 0; i < 4; i++) ctx.lineTo(8 * u - (i * 2 + 1) * 2 * u, (i % 2 ? 6 : 2) * u + fl); ctx.lineTo(-8 * u, 6 * u + fl); ctx.fill(); ctx.fillStyle = "#223"; ctx.beginPath(); ctx.arc(-3 * u, -10 * u + fl, 1.6 * u, 0, 7); ctx.arc(3 * u, -10 * u + fl, 1.6 * u, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
  ctx.restore();
}
// Monstres de Noël (pas d'image dans le bot pour eux : dessinés par le jeu)
function dessinerMobNoel(m, u, time, b) {
  const yeux = (ex, ey, c = "#111") => { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-ex, ey, 2.4 * u, 0, 7); ctx.arc(ex, ey, 2.4 * u, 0, 7); ctx.fill(); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(-ex, ey + .4 * u, 1.2 * u, 0, 7); ctx.arc(ex, ey + .4 * u, 1.2 * u, 0, 7); ctx.fill(); };
  switch (m.type) {
    case "bonhomme_neige": { const sw = Math.sin(m.anim * 2) * .08; ctx.rotate(sw); ctx.fillStyle = "#f4f8ff"; ctx.beginPath(); ctx.arc(0, 3 * u, 9 * u, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(0, -9 * u, 6.5 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#c8d8f0"; ctx.beginPath(); ctx.arc(2 * u, 5 * u, 6 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#222"; ctx.fillRect(-3 * u, -11 * u, 1.8 * u, 1.8 * u); ctx.fillRect(1.5 * u, -11 * u, 1.8 * u, 1.8 * u); for (let i = 0; i < 3; i++) ctx.fillRect(-.8 * u, -1 * u + i * 3.5 * u, 1.6 * u, 1.6 * u); ctx.fillStyle = "#f08a24"; ctx.beginPath(); ctx.moveTo(0, -8.5 * u); ctx.lineTo(6 * u, -7.5 * u); ctx.lineTo(0, -6.5 * u); ctx.fill(); ctx.fillStyle = m.rare ? "#d8b030" : "#c0302a"; ctx.fillRect(-6 * u, -4.5 * u, 12 * u, 2.5 * u); ctx.fillRect(3 * u, -4.5 * u, 2.5 * u, 7 * u); ctx.fillStyle = "#222"; ctx.fillRect(-5 * u, -17 * u, 10 * u, 2 * u); ctx.fillRect(-3.5 * u, -24 * u, 7 * u, 7 * u); break; }
    case "lutin_voleur": perso(0, 0, { corps: m.rare ? "#6a2a8a" : "#2a8a3a", peau: "#f1c79b", chapeau: "bonnet", chapeauC: m.rare ? "#2a1a3a" : "#c0302a", cheveux: "#e0a040" }, 0, m.anim * 2.5, true, time, .8); ctx.fillStyle = "#a86a2a"; ctx.beginPath(); ctx.ellipse(-8 * u, -2 * u, 5 * u, 6 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#ffd76a"; ctx.font = `${6 * u}px system-ui`; ctx.textAlign = "center"; ctx.fillText("🔔", 7 * u, -2 * u); break;
    case "renne_enrage": { const pa = Math.sin(m.anim * 3) * 2 * u; ctx.fillStyle = m.rare ? "#c8a050" : "#8a5a32"; ctx.fillRect(-9 * u + pa, 4 * u, 3 * u, 7 * u); ctx.fillRect(6 * u - pa, 4 * u, 3 * u, 7 * u); ctx.beginPath(); ctx.ellipse(0, 1 * u, 12 * u, 6 * u, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(11 * u, -6 * u - b / 2, 4.5 * u, 4 * u, .3, 0, 7); ctx.fill(); ctx.fillStyle = "#e02a2a"; ctx.beginPath(); ctx.arc(15 * u, -5 * u - b / 2, 1.8 * u, 0, 7); ctx.fill(); ctx.strokeStyle = "#e8d8b0"; ctx.lineWidth = 1.5 * u; ctx.beginPath(); for (const s of [-1, 1]) { ctx.moveTo(10 * u + s * 2 * u, -9 * u); ctx.lineTo(9 * u + s * 4 * u, -16 * u); ctx.lineTo(7 * u + s * 6 * u, -19 * u); ctx.moveTo(9 * u + s * 4 * u, -16 * u); ctx.lineTo(12 * u + s * 5 * u, -17 * u); } ctx.stroke(); ctx.fillStyle = "#f22"; ctx.fillRect(12 * u, -8 * u, 2 * u, 1.5 * u); break; }
    case "golem_glace": { const pa = Math.sin(m.anim * 1.5) * 1.5 * u; ctx.fillStyle = m.rare ? "#a8f0ff" : "#8ac8e8"; ctx.fillRect(-9 * u + pa, 4 * u, 6 * u, 7 * u); ctx.fillRect(3 * u - pa, 4 * u, 6 * u, 7 * u); ctx.beginPath(); ctx.moveTo(-11 * u, 5 * u); ctx.lineTo(-13 * u, -10 * u); ctx.lineTo(-4 * u, -16 * u); ctx.lineTo(6 * u, -15 * u); ctx.lineTo(12 * u, -8 * u); ctx.lineTo(10 * u, 5 * u); ctx.fill(); ctx.fillStyle = "#cfefff"; ctx.beginPath(); ctx.moveTo(-6 * u, -12 * u); ctx.lineTo(0, -15 * u); ctx.lineTo(4 * u, -9 * u); ctx.fill(); ctx.fillStyle = "#5aa8d8"; ctx.fillRect(-14 * u, -6 * u + pa, 4 * u, 10 * u); ctx.fillRect(11 * u, -6 * u - pa, 4 * u, 10 * u); ctx.fillStyle = "#e0ffff"; ctx.fillRect(-5 * u, -8 * u, 3 * u, 2 * u); ctx.fillRect(2 * u, -8 * u, 3 * u, 2 * u); break; }
    case "krampus": case "krampus_dore": { const dore = m.type === "krampus_dore", sw = Math.sin(time * 1.4) * 1.5 * u; ctx.fillStyle = dore ? "#a8802a" : "#3a2a2a"; ctx.fillRect(-7 * u, 4 * u, 5 * u, 7 * u); ctx.fillRect(2 * u, 4 * u, 5 * u, 7 * u); ctx.beginPath(); ctx.ellipse(0, -3 * u + sw, 11 * u, 11 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#e8f0ff"; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(-9 * u + i * 3.6 * u, -12 * u + sw + (i % 2) * 2 * u, 2.2 * u, 0, 7); ctx.fill(); }
      ctx.fillStyle = dore ? "#d8b040" : "#5a3a3a"; ctx.beginPath(); ctx.arc(0, -14 * u + sw, 6 * u, 0, 7); ctx.fill(); ctx.strokeStyle = dore ? "#ffe08a" : "#1a1a1a"; ctx.lineWidth = 2.4 * u; ctx.beginPath(); ctx.moveTo(-4 * u, -18 * u + sw); ctx.quadraticCurveTo(-10 * u, -24 * u, -7 * u, -30 * u); ctx.moveTo(4 * u, -18 * u + sw); ctx.quadraticCurveTo(10 * u, -24 * u, 7 * u, -30 * u); ctx.stroke();
      ctx.fillStyle = "#ff3a1a"; ctx.fillRect(-3.5 * u, -15 * u + sw, 2.2 * u, 1.6 * u); ctx.fillRect(1.4 * u, -15 * u + sw, 2.2 * u, 1.6 * u); ctx.fillStyle = "#c0302a"; ctx.beginPath(); ctx.ellipse(0, -10 * u + sw, 1.6 * u, 4 * u, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = "#9aa0aa"; ctx.lineWidth = 1.2 * u; ctx.setLineDash([2 * u, 1.5 * u]); ctx.beginPath(); ctx.moveTo(-11 * u, 0); ctx.quadraticCurveTo(0, 8 * u + sw, 11 * u, 0); ctx.stroke(); ctx.setLineDash([]); break; }
    default: ctx.font = `${20 * u}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(D.mobs[m.type]?.emoji || "👾", 0, -2 * u);
  }
}
// Décors supplémentaires (désert, cimetière, Noël, bibliothèques, cristaux)
function dessinerDecoExtra(d, X, Y, time, n) {
  const u = TS / 32, Wp = d.w * TS, Hp = d.h * TS, cx = X + Wp / 2, bas = Y + Hp;
  const ombreD = (rx, ry = .28) => { ctx.fillStyle = "#00000030"; ctx.beginPath(); ctx.ellipse(cx + 2 * u, bas - 3 * u, rx, rx * ry, 0, 0, 7); ctx.fill(); };
  switch (d.k) {
    case "palmier": { ombreD(14 * u); ctx.strokeStyle = "#8a6a3a"; ctx.lineWidth = 4 * u; ctx.beginPath(); ctx.moveTo(cx, bas - 3 * u); ctx.quadraticCurveTo(cx + 6 * u, bas - 24 * u, cx + 2 * u, bas - 46 * u); ctx.stroke(); const tx = cx + 2 * u, ty = bas - 46 * u, sw = Math.sin(time * 1.5 + d.ph) * .08;
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + sw; ctx.save(); ctx.translate(tx, ty); ctx.rotate(a); ctx.fillStyle = i % 2 ? "#3a8a3a" : "#4aa84a"; ctx.beginPath(); ctx.ellipse(11 * u, 3 * u, 12 * u, 3.5 * u, .35, 0, 7); ctx.fill(); ctx.restore(); }
      ctx.fillStyle = "#6b4423"; ctx.beginPath(); ctx.arc(tx - 2 * u, ty + 3 * u, 2.4 * u, 0, 7); ctx.arc(tx + 2 * u, ty + 3 * u, 2.4 * u, 0, 7); ctx.fill(); break; }
    case "tombe": { ombreD(10 * u); ctx.fillStyle = "#7a7a82"; ctx.beginPath(); ctx.roundRect(cx - 8 * u, bas - 24 * u, 16 * u, 22 * u, [8 * u, 8 * u, 0, 0]); ctx.fill(); ctx.fillStyle = "#5a5a62"; ctx.fillRect(cx - 1 * u, bas - 20 * u, 2 * u, 9 * u); ctx.fillRect(cx - 4 * u, bas - 17 * u, 8 * u, 2 * u); ctx.fillStyle = "#4a6a3a"; ctx.beginPath(); ctx.ellipse(cx - 6 * u, bas - 3 * u, 5 * u, 2 * u, 0, 0, 7); ctx.fill(); break; }
    case "sapin": { const noel = noelActif(); ombreD(14 * u); ctx.fillStyle = "#6b4423"; ctx.fillRect(cx - 2.5 * u, bas - 10 * u, 5 * u, 8 * u); ctx.fillStyle = "#1f6a3a";
      for (let i = 0; i < 4; i++) { const w2 = (18 - i * 4) * u, yy = bas - 10 * u - i * 10 * u; ctx.beginPath(); ctx.moveTo(cx - w2, yy); ctx.lineTo(cx, yy - 16 * u); ctx.lineTo(cx + w2, yy); ctx.fill(); }
      if (noel) { const cols = ["#ff4a4a", "#ffd24a", "#4ab8ff", "#ff8ad8"]; for (let i = 0; i < 14; i++) { const t2 = (i * 37) % 100 / 100, yy = bas - 14 * u - t2 * 38 * u, xx = cx + Math.sin(i * 2.3) * (16 - t2 * 14) * u; ctx.fillStyle = cols[(i + Math.floor(time * 2)) % 4]; ctx.beginPath(); ctx.arc(xx, yy, 1.8 * u, 0, 7); ctx.fill(); }
        ctx.fillStyle = "#ffe14a"; ctx.save(); ctx.translate(cx, bas - 56 * u); ctx.rotate(time * .5); ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 2.5 * u : 6 * u, a = i * .628; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.fill(); ctx.restore();
        ctx.font = `${9 * u}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("🎁", cx - 12 * u, bas - 5 * u); ctx.fillText("🎁", cx + 13 * u, bas - 4 * u); } break; }
    case "calendrier": { if (!noelActif()) { ombreD(8 * u); ctx.fillStyle = "#6b4423"; ctx.fillRect(cx - 1.5 * u, bas - 16 * u, 3 * u, 14 * u); break; } ombreD(10 * u); ctx.fillStyle = "#6b4423"; ctx.fillRect(cx - 1.5 * u, bas - 14 * u, 3 * u, 12 * u); ctx.fillStyle = "#c0302a"; ctx.fillRect(cx - 11 * u, bas - 38 * u, 22 * u, 24 * u); ctx.fillStyle = "#f4e8c8";
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) ctx.fillRect(cx - 9.5 * u + i * 5 * u, bas - 36 * u + j * 5.5 * u, 4 * u, 4.5 * u); ctx.fillStyle = "#2a8a3a"; ctx.fillRect(cx - 11 * u, bas - 40 * u, 22 * u, 3 * u); break; }
    case "livres": { ombreD(10 * u); ctx.fillStyle = "#6b4423"; ctx.fillRect(cx - 10 * u, bas - 14 * u, 20 * u, 12 * u); for (let i = 0; i < 4; i++) { ctx.fillStyle = ["#a83a2e", "#3a6fa8", "#3a8a4a", "#d8b04a"][i]; ctx.fillRect(cx - 9 * u + i * 4.6 * u, bas - 24 * u + (i % 2) * 2 * u, 4 * u, 10 * u - (i % 2) * 2 * u); }
      ctx.fillStyle = `rgba(200,180,255,${.4 + Math.sin(time * 3) * .2})`; ctx.font = `${9 * u}px system-ui`; ctx.textAlign = "center"; ctx.fillText("📖", cx, bas - 30 * u + Math.sin(time * 2) * 2 * u); break; }
    case "cristal": { ombreD(9 * u); const pul = .6 + Math.sin(time * 2 + d.ph) * .4; ctx.fillStyle = `rgba(150,120,255,${.25 * pul})`; ctx.beginPath(); ctx.arc(cx, bas - 16 * u, 14 * u, 0, 7); ctx.fill();
      for (const [ox, h2, c] of [[-5, 18, "#9a7ae8"], [4, 26, "#b89aff"], [0, 14, "#7a5ad8"]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(cx + ox * u - 3.5 * u, bas - 3 * u); ctx.lineTo(cx + ox * u, bas - (3 + h2) * u); ctx.lineTo(cx + ox * u + 3.5 * u, bas - 3 * u); ctx.fill(); } break; }
  }
}
function dessinerSpot(s, x, y, time) {
  const u = TS / 32, k = .6 + Math.sin(time * 4 + s.x) * .4;
  ctx.fillStyle = s.kind === "riviere" ? `rgba(120,200,255,${k})` : `rgba(255,240,140,${k})`;
  for (let i = 0; i < 4; i++) { const a = time * 2 + i * 1.57; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 7 * u, y + Math.sin(a) * 5 * u, 1.8 * u, 0, 7); ctx.fill(); }
  ctx.font = `${14 * u}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(s.kind === "riviere" ? "💎" : "🌿", x, y + Math.sin(time * 3 + s.y) * 1.5 * u);
}
function dessinerBestiole(b, x, y, time) {
  const u = TS / 32, f = b.face, mv = b.vx || b.vy;
  if (b.k === "lapin_blanc") return dessinerAnimal("lapin_blanc", x, y, time, b.anim, !!mv, f);
  ctx.save(); ctx.translate(x, y); ctx.scale(f, 1);
  if (b.k === "poule") { ombre(0, 5 * u, 5 * u); const pk = !mv && Math.sin(time * 3 + b.anim) > .6 ? 3 * u : 0, saut = mv ? Math.abs(Math.sin(b.anim)) * 2 * u : 0;
    ctx.fillStyle = "#f0a020"; ctx.fillRect(-2 * u, 1 * u - saut, 1 * u, 4 * u); ctx.fillRect(1 * u, 1 * u - saut, 1 * u, 4 * u);
    ctx.fillStyle = "#fafafa"; ctx.beginPath(); ctx.ellipse(0, -2 * u - saut, 6 * u, 4.5 * u, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(-5 * u, -3 * u - saut); ctx.lineTo(-8 * u, -7 * u - saut); ctx.lineTo(-4 * u, -5 * u - saut); ctx.fill();
    ctx.beginPath(); ctx.arc(4 * u, -6 * u - saut + pk, 3 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#e03a2a"; ctx.beginPath(); ctx.arc(4 * u, -9 * u - saut + pk, 1.6 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#f0a020"; ctx.beginPath(); ctx.moveTo(6.5 * u, -6.5 * u - saut + pk); ctx.lineTo(9 * u, -5.5 * u - saut + pk); ctx.lineTo(6.5 * u, -4.5 * u - saut + pk); ctx.fill(); ctx.fillStyle = "#222"; ctx.fillRect(4.5 * u, -7 * u - saut + pk, 1.2 * u, 1.2 * u); }
  else if (b.k === "chat") { ombre(0, 5 * u, 7 * u); const ass = !mv; ctx.fillStyle = "#e08a3a"; if (ass) { ctx.beginPath(); ctx.ellipse(0, -1 * u, 5 * u, 6 * u, 0, 0, 7); ctx.fill(); } else { ctx.beginPath(); ctx.ellipse(0, 0, 8 * u, 4 * u, 0, 0, 7); ctx.fill(); ctx.fillRect(-6 * u, 1 * u, 2 * u, 4 * u + Math.sin(b.anim) * u); ctx.fillRect(4 * u, 1 * u, 2 * u, 4 * u - Math.sin(b.anim) * u); }
    ctx.beginPath(); ctx.arc(5 * u, -6 * u, 4 * u, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(2 * u, -8 * u); ctx.lineTo(3 * u, -12 * u); ctx.lineTo(5 * u, -9 * u); ctx.moveTo(6 * u, -9 * u); ctx.lineTo(8 * u, -12 * u); ctx.lineTo(8.5 * u, -7.5 * u); ctx.fill();
    ctx.strokeStyle = "#e08a3a"; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(-7 * u, -1 * u); ctx.quadraticCurveTo(-12 * u, -6 * u + Math.sin(time * 3) * 3 * u, -10 * u, -11 * u); ctx.stroke();
    ctx.fillStyle = "#2a4a1a"; ctx.fillRect(5.5 * u, -7 * u, 1.2 * u, 1.6 * u); ctx.fillRect(7.5 * u, -7 * u, 1.2 * u, 1.6 * u); }
  else if (b.k === "canard") { const fl = Math.sin(time * 2 + b.anim) * u; ctx.fillStyle = "#ffffff40"; ctx.beginPath(); ctx.ellipse(0, 3 * u, 9 * u, 2.5 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#8a6a3a"; ctx.beginPath(); ctx.ellipse(0, -1 * u + fl, 7 * u, 4 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#2a7a4a"; ctx.beginPath(); ctx.arc(5 * u, -6 * u + fl, 3 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#f0a020"; ctx.fillRect(7 * u, -6 * u + fl, 4 * u, 1.8 * u); ctx.fillStyle = "#fff"; ctx.fillRect(3 * u, -3.5 * u + fl, 4 * u, 1 * u); }
  ctx.restore();
}
function dessinerMob(m, x, y, time) {
  const u = TS / 32, MD = D.mobs[m.type], b = Math.sin(m.anim * 2) * 2 * u; let sc = m.boss ? 2.2 : (m.type === "meute_loups" || m.type === "golem_glace" ? 1.25 : 1) * (m.garde ? .8 : 1);
  if (m.haut) { ctx.fillStyle = "#0004"; ctx.beginPath(); ctx.ellipse(x, y + 8 * u * sc, 10 * u * sc, 4 * u * sc, 0, 0, 7); ctx.fill(); y -= m.haut * TS; }
  if (m.etat === "prep" && !m.atq?.nul) { x += Math.sin(time * 70) * 1.5 * u; sc *= 1 + Math.sin(time * 20) * .04; }
  if (m.rage) { ctx.fillStyle = `rgba(255,60,30,${.18 + Math.sin(time * 8) * .08})`; ctx.beginPath(); ctx.arc(x, y - 4 * u * sc, 16 * u * sc, 0, 7); ctx.fill(); }
  if (m.mort !== undefined) { ctx.globalAlpha = Math.max(0, m.mort / .5); sc *= 1 + (.5 - m.mort); }
  if (m.apparition > 0) { sc *= 1 - m.apparition / .6; ctx.globalAlpha = 1 - m.apparition / .6; }
  const oriente = ["vorpalin", "serpent", "loup", "meute_loups", "renne_enrage"].includes(m.type) ? (m.face || 1) : 1;
  ctx.save(); ctx.translate(x, y); ctx.scale(sc * oriente, sc);
  if (m.rare) { ctx.fillStyle = `rgba(255,215,90,${.25 + Math.sin(time * 5) * .15})`; ctx.beginPath(); ctx.arc(0, -4 * u, 15 * u, 0, 7); ctx.fill(); }
  if (m.boss) { ctx.fillStyle = `rgba(120,255,120,${.12 + Math.sin(time * 2) * .06})`; ctx.beginPath(); ctx.arc(0, 0, 18 * u, 0, 7); ctx.fill(); }
  ombre(0, 9 * u, 10 * u);
  const yeux = (ex, ey, c = "#111") => { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-ex, ey, 2.6 * u, 0, 7); ctx.arc(ex, ey, 2.6 * u, 0, 7); ctx.fill(); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(-ex, ey + .5 * u, 1.3 * u, 0, 7); ctx.arc(ex, ey + .5 * u, 1.3 * u, 0, 7); ctx.fill(); };
  switch (m.type) {
    case "slime": case "roi_slime": case "empereur_slime": {
      const col = m.type === "empereur_slime" ? "#8a5ad8" : (m.rare ? "#e0c040" : "#5ccf5c");
      const saut = m.boss ? Math.abs(Math.sin(time * 1.5)) * 2 * u : Math.max(0, Math.sin(m.anim * 2.2)) * 5 * u, ecr = m.boss ? 0 : Math.max(0, -Math.sin(m.anim * 2.2)) * 2 * u;
      ctx.fillStyle = col; ctx.globalAlpha *= .92; ctx.beginPath(); ctx.ellipse(0, 3 * u - saut, 11 * u + ecr, 8 * u - ecr + saut * .2, 0, Math.PI, 0); ctx.lineTo(11 * u + ecr, 9 * u - saut); ctx.quadraticCurveTo(0, 11 * u - saut, -11 * u - ecr, 9 * u - saut); ctx.fill(); ctx.globalAlpha = m.apparition > 0 ? 1 - m.apparition / .6 : 1;
      ctx.fillStyle = "#ffffff70"; ctx.beginPath(); ctx.ellipse(-5 * u, -2 * u - saut, 2.5 * u, 1.8 * u, -.5, 0, 7); ctx.fill(); yeux(4 * u, 2 * u - saut);
      if (m.boss) { ctx.fillStyle = "#f5c542"; ctx.beginPath(); ctx.moveTo(-6 * u, -6 * u - saut); ctx.lineTo(-6 * u, -12 * u - saut); ctx.lineTo(-3 * u, -8 * u - saut); ctx.lineTo(0, -13 * u - saut); ctx.lineTo(3 * u, -8 * u - saut); ctx.lineTo(6 * u, -12 * u - saut); ctx.lineTo(6 * u, -6 * u - saut); ctx.fill(); ctx.fillStyle = "#e04a6a"; ctx.beginPath(); ctx.arc(0, -9 * u - saut, 1.2 * u, 0, 7); ctx.fill(); }
      break; }
    case "vorpalin": { const saut = Math.max(0, Math.sin(m.anim * 2.5)) * 3 * u; ctx.fillStyle = m.rare ? "#f0e0a0" : "#e8e0d0"; ctx.beginPath(); ctx.ellipse(0, 3 * u - saut, 9 * u, 7 * u, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(-4 * u, -8 * u - saut, 2.5 * u, 7 * u, -.2 + Math.sin(time * 3) * .1, 0, 7); ctx.ellipse(4 * u, -8 * u - saut, 2.5 * u, 7 * u, .2, 0, 7); ctx.fill(); ctx.fillStyle = "#f0b8c0"; ctx.beginPath(); ctx.ellipse(4 * u, -8 * u - saut, 1.2 * u, 5 * u, .2, 0, 7); ctx.fill(); yeux(3.5 * u, 1 * u - saut, "#c22"); ctx.fillStyle = "#bbb"; ctx.fillRect(7 * u, 0 - saut, 6 * u, 1.5 * u); ctx.fillStyle = "#6b4423"; ctx.fillRect(6 * u, -.5 * u - saut, 2 * u, 2.5 * u); break; }
    case "champignon": { const dd = Math.sin(m.anim * 2) * 1.5 * u; ctx.fillStyle = "#efe2c6"; ctx.fillRect(-5 * u, -1 * u, 10 * u, 10 * u); ctx.fillRect(-5 * u + dd, 7 * u, 3 * u, 3 * u); ctx.fillRect(2 * u - dd, 7 * u, 3 * u, 3 * u); ctx.fillStyle = m.rare ? "#d8a020" : "#c8382e"; ctx.beginPath(); ctx.ellipse(0, -2 * u + b / 3, 12 * u, 8 * u, 0, Math.PI, 0); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-5 * u, -6 * u + b / 3, 2 * u, 0, 7); ctx.arc(4 * u, -7 * u + b / 3, 2.4 * u, 0, 7); ctx.fill(); yeux(2.5 * u, 3 * u); break; }
    case "serpent": { ctx.strokeStyle = m.rare ? "#d8b030" : "#3c9a4a"; ctx.lineWidth = 6 * u; ctx.lineCap = "round"; ctx.beginPath(); for (let i = 0; i <= 10; i++) { const px = -11 * u + i * 2 * u, py = 5 * u + Math.sin(i * .9 + m.anim * 2) * 3 * u; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke(); ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.ellipse(10 * u, 0, 5 * u, 4 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#ff0"; ctx.fillRect(11 * u, -2 * u, 1.5 * u, 1.5 * u); if (Math.sin(time * 6 + m.anim) > .5) { ctx.strokeStyle = "#e03a3a"; ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.moveTo(15 * u, 0); ctx.lineTo(18 * u, 0); ctx.lineTo(19 * u, -1 * u); ctx.moveTo(18 * u, 0); ctx.lineTo(19 * u, 1 * u); ctx.stroke(); } break; }
    case "gobelin": perso(0, 0, { corps: m.rare ? "#b08a2a" : "#6b4a2a", peau: "#6aa84a", cheveux: "#3a5a2a" }, 0, m.anim * 2, true, time); ctx.fillStyle = "#6aa84a"; ctx.beginPath(); ctx.moveTo(-6 * u, -13 * u); ctx.lineTo(-12 * u, -16 * u); ctx.lineTo(-6 * u, -10 * u); ctx.moveTo(6 * u, -13 * u); ctx.lineTo(12 * u, -16 * u); ctx.lineTo(6 * u, -10 * u); ctx.fill(); ctx.fillStyle = "#8b5e34"; ctx.fillRect(8 * u, -10 * u, 2.5 * u, 14 * u); ctx.fillStyle = "#6b4423"; ctx.beginPath(); ctx.arc(9.2 * u, -11 * u, 3.5 * u, 0, 7); ctx.fill(); break;
    case "loup": case "meute_loups": {
      const dl = (ox, oy, s2) => { ctx.save(); ctx.translate(ox, oy); ctx.scale(s2, s2); const pa = Math.sin(m.anim * 3) * 2 * u; ctx.fillStyle = m.rare ? "#c0a060" : "#6e6e78"; ctx.fillRect(-8 * u + pa, 6 * u, 3 * u, 4 * u); ctx.fillRect(5 * u - pa, 6 * u, 3 * u, 4 * u); ctx.beginPath(); ctx.ellipse(0, 2 * u, 11 * u, 6 * u, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(-10 * u, 0); ctx.quadraticCurveTo(-16 * u, -4 * u + Math.sin(time * 5) * 2 * u, -17 * u, 2 * u); ctx.lineTo(-10 * u, 3 * u); ctx.fill(); ctx.beginPath(); ctx.ellipse(10 * u, -4 * u - b / 2, 5.5 * u, 4.5 * u, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(8 * u, -8 * u); ctx.lineTo(9 * u, -13 * u); ctx.lineTo(12 * u, -8 * u); ctx.fill(); ctx.fillStyle = "#ff4"; ctx.fillRect(11 * u, -6 * u, 2 * u, 1.5 * u); ctx.fillStyle = "#222"; ctx.fillRect(14.5 * u, -4 * u, 1.5 * u, 1.5 * u); ctx.restore(); };
      if (m.type === "meute_loups") { dl(-7 * u, -4 * u, .7); dl(7 * u, -5 * u, .7); } dl(0, 0, 1); break; }
    case "arbre_vivant": { const pa = Math.sin(m.anim * 2) * 2 * u; ctx.fillStyle = "#5a3a1e"; ctx.fillRect(-5 * u, -6 * u, 10 * u, 15 * u); ctx.fillRect(-8 * u + pa, 6 * u, 4 * u, 4 * u); ctx.fillRect(4 * u - pa, 6 * u, 4 * u, 4 * u); ctx.strokeStyle = "#5a3a1e"; ctx.lineWidth = 2.5 * u; ctx.beginPath(); ctx.moveTo(-5 * u, -3 * u); ctx.lineTo(-11 * u, -8 * u - pa); ctx.moveTo(5 * u, -3 * u); ctx.lineTo(11 * u, -8 * u + pa); ctx.stroke(); ctx.fillStyle = m.rare ? "#a08a2a" : "#2e6b2a"; ctx.beginPath(); ctx.arc(0, -12 * u + b / 3, 11 * u, 0, 7); ctx.fill(); ctx.fillStyle = m.rare ? "#c0a84a" : "#3d8a35"; ctx.beginPath(); ctx.arc(-4 * u, -15 * u + b / 3, 5 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#ffcc33"; ctx.fillRect(-3.5 * u, -2 * u, 2.5 * u, 2.5 * u); ctx.fillRect(1 * u, -2 * u, 2.5 * u, 2.5 * u); ctx.fillStyle = "#2a1a0a"; ctx.fillRect(-3 * u, 3 * u, 6 * u, 1.5 * u); break; }
    default: dessinerMobNoel(m, u, time, b); break;
    case "guepe": { const fl = Math.sin(time * 40) * 3 * u; ctx.fillStyle = "#ffffff99"; ctx.beginPath(); ctx.ellipse(-3 * u, -8 * u - b, 4 * u, 7 * u + fl, -.5, 0, 7); ctx.ellipse(3 * u, -8 * u - b, 4 * u, 7 * u - fl, .5, 0, 7); ctx.fill(); ctx.fillStyle = m.rare ? "#ff9a2a" : "#f5c518"; ctx.beginPath(); ctx.ellipse(0, -2 * u - b, 7 * u, 9 * u, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#222"; ctx.fillRect(-7 * u, -3 * u - b, 14 * u, 2 * u); ctx.fillRect(-6 * u, 2 * u - b, 12 * u, 2 * u); ctx.beginPath(); ctx.moveTo(-2 * u, 7 * u - b); ctx.lineTo(0, 11 * u - b); ctx.lineTo(2 * u, 7 * u - b); ctx.fill(); yeux(3 * u, -7 * u - b, "#c00"); break; }
  }
  ctx.restore(); ctx.globalAlpha = 1;
  if (m.flash > 0 && m.mort === undefined) { ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = Math.min(1, m.flash / .12) * .6; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(x, y - 5 * u * sc, 12 * u * sc, 11 * u * sc, 0, 0, 7); ctx.fill(); ctx.restore(); }
  if (m.mort !== undefined) return;
  const niv = m.s ? m.s.niveau : MD.niveau, col = niv > S.niv + 3 ? "#ff7b6b" : niv > S.niv ? "#ffd76a" : "#cfe8c8";
  if (m.alerte > 0) bulle(x, y - (m.boss ? 56 : 30) * u - (.9 - m.alerte) * 8 * u, "❗", "#ff6b5b");
  else if (m.etat === "prep" && !m.atq?.nul) bulle(x, y - (m.boss ? 56 : 30) * u, "⚠️", "#ff6b5b");
  else if (!m.garde && !m.aggro && Math.hypot(m.x - P.x, m.y - P.y) < 6) bulle(x, y - (m.boss ? 56 : 26) * u, (m.boss ? "👑 " : m.rare ? "✨" : "") + "Nv " + niv, col);
  if (m.s) dessinerBarreMob(m, x, y);
}
function dessinerParticules(camX, camY, time, lumineux) {
  const u = TS / 32;
  for (const p of parts) {
    const glow = p.type === "luciole" || p.type === "etincelle" || p.type === "eclat";
    if (glow !== lumineux) continue;
    const x = p.x * TS - camX, y = p.y * TS - camY, k = p.t / p.vie, a = Math.min(1, (1 - k) * 2, p.t * 4);
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    switch (p.type) {
      case "papillon": { const ail = Math.abs(Math.sin(time * 14 + p.ph)) * 4 * u; ctx.globalAlpha = a; ctx.fillStyle = p.c; ctx.beginPath(); ctx.ellipse(x - ail / 2, y, ail, 3 * u, -.4, 0, 7); ctx.ellipse(x + ail / 2, y, ail, 3 * u, .4, 0, 7); ctx.fill(); ctx.fillStyle = "#333"; ctx.fillRect(x - .5 * u, y - 2 * u, 1 * u, 4 * u); break; }
      case "luciole": { const bl = .5 + .5 * Math.sin(time * 4 + p.ph * 3); ctx.globalAlpha = a * bl; ctx.fillStyle = "rgba(200,255,120,.35)"; ctx.beginPath(); ctx.arc(x, y, 5 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#e8ff90"; ctx.beginPath(); ctx.arc(x, y, 1.5 * u, 0, 7); ctx.fill(); break; }
      case "feuille": { ctx.globalAlpha = a; ctx.fillStyle = p.c; ctx.save(); ctx.translate(x, y); ctx.rotate(time * 2 + p.ph); ctx.beginPath(); ctx.ellipse(0, 0, 3 * u, 1.6 * u, 0, 0, 7); ctx.fill(); ctx.restore(); break; }
      case "fumee": { ctx.globalAlpha = (1 - k) * .35; ctx.fillStyle = "#d8d8d8"; ctx.beginPath(); ctx.arc(x, y, (4 + k * 12) * u, 0, 7); ctx.fill(); break; }
      case "neige": { ctx.globalAlpha = a * .9; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, (1.2 + (p.ph % 1.5)) * u, 0, 7); ctx.fill(); break; }
      case "brume": { ctx.globalAlpha = Math.min(1, (1 - k) * 2, p.t) * .18; ctx.fillStyle = "#c8c8f0"; ctx.beginPath(); ctx.ellipse(x, y, 60 * u, 18 * u, 0, 0, 7); ctx.fill(); break; }
      case "poussiere": { ctx.globalAlpha = (1 - k) * .5; ctx.fillStyle = map.id === "bois" || map.id === "coeur" ? "#6a5a3a" : "#d8c8a0"; ctx.beginPath(); ctx.arc(x, y, (1.5 + k * 3) * u, 0, 7); ctx.fill(); break; }
      case "herbe": { ctx.globalAlpha = 1 - k; ctx.fillStyle = "#7ac85a"; ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot + time * 8); ctx.fillRect(-1.5 * u, -.6 * u, 3 * u, 1.2 * u); ctx.restore(); break; }
      case "etincelle": { ctx.globalAlpha = 1 - k; ctx.fillStyle = k < .4 ? "#ffe080" : "#f08a24"; ctx.beginPath(); ctx.arc(x + Math.sin(time * 10 + p.ph) * u, y, (1.4 - k) * u, 0, 7); ctx.fill(); break; }
      case "goutte": { ctx.globalAlpha = (1 - k) * .9; ctx.fillStyle = "#cfe8ff"; ctx.beginPath(); ctx.arc(x, y, 1.3 * u, 0, 7); ctx.fill(); break; }
      case "bulle": { ctx.globalAlpha = 1 - k; ctx.strokeStyle = "#8af08a"; ctx.lineWidth = .8 * u; ctx.beginPath(); ctx.arc(x, y, (1 + k * 1.5) * u, 0, 7); ctx.stroke(); break; }
      case "eclat": { ctx.globalAlpha = 1 - k; ctx.fillStyle = p.c || "#fff6c0"; const r = (2.5 - k * 1.5) * u; ctx.beginPath(); ctx.moveTo(x, y - r * 2); ctx.lineTo(x + r * .5, y - r * .5); ctx.lineTo(x + r * 2, y); ctx.lineTo(x + r * .5, y + r * .5); ctx.lineTo(x, y + r * 2); ctx.lineTo(x - r * .5, y + r * .5); ctx.lineTo(x - r * 2, y); ctx.lineTo(x - r * .5, y - r * .5); ctx.fill(); break; }
      case "note": { ctx.globalAlpha = 1 - k; ctx.fillStyle = "#ffe6a8"; ctx.font = `bold ${10 * u}px system-ui`; ctx.textAlign = "center"; ctx.fillText(p.txt, x + Math.sin(time * 3 + p.ph) * 3 * u, y); break; }
    }
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- UI : HUD, TOASTS
function majHUD() {
  if (!S) return; const s = st(); S.hp = Math.min(S.hp, s.hpMax); S.mp = Math.min(S.mp, s.mpMax);
  $("hn").textContent = `${S.nom} · Nv ${S.niv}${S.titre ? " · " + S.titre : ""}`; const dehors = map && !villageIci();
  $("hor").textContent = `🪙 ${S.or}${S.sacOr && dehors ? " (+" + S.sacOr + ")" : ""}${noelActif() ? " ❄️ " + S.flocons : ""}${dehors ? " 🎒 " + remplissageSac() + "/" + placesSac() : ""}`;
  $("hhp").style.width = $("hhpu").style.width = (100 * S.hp / s.hpMax) + "%"; $("hhpt").textContent = `${S.hp}/${s.hpMax} HP`;
  $("hmp").style.width = (100 * S.mp / s.mpMax) + "%"; $("hmpt").textContent = `${S.mp}/${s.mpMax} MP`;
  $("hxp").style.width = (100 * S.xp / xpPour(S.niv)) + "%";
}
let toastT;
// Le bot parle en « tours » et en commandes Discord : on traduit pour le combat en temps réel
const CMD_BOT = { "/utiliser": "le menu ☰ → Objets", "/voyager": "☰ → Quêtes → 🗺️ Voyager", "/grimoire": "le grimoire (bibliothèque)", "/forgeron": "la forge de Brom", "/craft": "☰ → Craft", "/quetes": "le tableau des quêtes", "/parler": "en parlant aux habitants", "/marchand": "le marché", "/classe": "☰ → Profil", "/sac": "Mila (Herboristerie de Firstia)", "/avent": "le calendrier de l'Avent (place de Firstia)", "/expedition": "les zones sauvages" };
function txtJeu(t) {
  if (!t || typeof t !== "string") return t;
  return t.replace(/(\d+) dégâts\s*\/\s*tour pendant (\d+) tours?/g, (_, d, n) => `${d} dégâts toutes les 1,5 s pendant ${fmtS(n * 1.5)} s`)
    .replace(/(\d+) HP\s*\/\s*tour pendant (\d+) tours?/g, (_, d, n) => `${d} HP toutes les 1,5 s pendant ${fmtS(n * TOUR)} s`)
    .replace(/(\d+) HP par tour pendant (\d+) tours?/g, (_, d, n) => `${d} HP toutes les 1,5 s pendant ${fmtS(n * TOUR)} s`)
    .replace(/(\d+) HP par tour( en combat)?/g, "$1 HP toutes les 1,5 s en combat")
    .replace(/pendant (\d+) tours?/g, (_, n) => `pendant ${fmtS(n * TOUR)} s`)
    .replace(/\(il perd son tour, sauf boss\)/g, "(immobilisé 2 s, sauf boss)").replace(/\(il perd son tour\)/g, "(gelé 1,5 s)").replace(/il perd son prochain tour/g, "il est étourdi 2 s")
    .replace(/ ?\(prend ton tour\)/g, "").replace(/ ce tour \(pas d'attaque\)/g, "").replace(/Frappe 2 fois par attaque/g, "Combo rapide de 4 coups").replace(/2 coups par attaque/g, "combo de 4 coups rapides")
    .replace(/\/[a-z][a-z_-]+/g, c => CMD_BOT[c] || c);
}
function toast(t) { t = txtJeu(t); const e = $("toast"); e.textContent = t; e.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => e.style.opacity = 0, 2600); }
let zoneT;
function zoneToast(t) { const e = $("zonetoast"); e.innerText = t; e.style.opacity = 1; clearTimeout(zoneT); zoneT = setTimeout(() => e.style.opacity = 0, 1800); }

// ---------------------------------------------------------------- DIALOGUES
function dire(nom, texte, choix) { // choix: [[label, fn]]
  texte = txtJeu(texte); if (choix) choix = choix.map(([l, f]) => [txtJeu(l), f]);
  uiOuverte = true; $("dlg").classList.remove("hidden"); $("dlgname").textContent = nom; $("dlgtext").textContent = texte;
  const ch = $("dlgch"); ch.innerHTML = "";
  for (const [lab, fn] of (choix || [["Continuer", null]])) {
    const b = document.createElement("button"); b.className = "btn"; b.textContent = lab;
    b.onclick = () => { fermerDlg(); if (fn) fn(); }; ch.appendChild(b);
  }
}
function fermerDlg() { $("dlg").classList.add("hidden"); uiOuverte = !$("panel").classList.contains("hidden"); majHUD(); }
function seq(nom, lignes, fin) { const [l, ...r] = lignes.filter(Boolean); if (!l) { if (fin) fin(); return; } dire(nom, l, [[r.length ? "Suivant ▸" : "OK", () => seq(nom, r, fin)]]); }
// Dialogue du bot à 2 réponses. cb(bon) si c'est une proposition (une réponse a "bon": true)
function dialogueChoix(nom, dlg, cb, apres) {
  if (!dlg) { if (apres) apres(); return; }
  dire(nom, dlg.texte, (dlg.choix || []).map(c => [c.label, () => { dire(nom, c.reponse, [["OK", () => { if (cb) cb(!!c.bon); if (apres) apres(); }]]); }]));
}
const bloquerPnj = id => { S.pnj.bloques[id] = auj(); sauver(true); };
const pnjCache = p => (p.event === "noel" && !noelActif()) || (p.role === "hab" && S.pnj.enfuis[p.id] === auj());

// ---------------------------------------------------------------- QUÊTES (village, habitants, histoire, Noël)
function queteDispo(id) {
  const q = D.quetes[id]; if (!q) return false;
  if (q.event === "noel" && !noelActif()) return false;
  if (S.quetes[id]) return false;
  if (q.quotidienne ? S.quetesFaites[id] === auj() : S.quetesFaites[id]) return false;
  if (q.requiert && !S.quetesFaites[q.requiert]) return false;
  if (q.classes && !q.classes.includes(S.classe)) return false;
  if (q.condition_objet && !qte(q.condition_objet)) return false;
  return true;
}
const niveauOk = q => S.niv >= (q.niveau || 1);
function accepter(id) { S.quetes[id] = { etape: 0, compte: 0 }; toast("📜 Quête acceptée : " + D.quetes[id].nom); sauver(true); }
const etapeCourante = id => S.quetes[id] && D.quetes[id].etapes[S.quetes[id].etape];
const queteTerminee = id => S.quetes[id] && S.quetes[id].etape >= D.quetes[id].etapes.length;
function avancer(id) { const q = D.quetes[id], e = S.quetes[id]; e.etape++; e.compte = 0; const m = queteTerminee(id) ? `✅ ${q.nom} : terminée ! Va la rendre (${D.villagesL[q.village]?.nom || "au village"}).` : `📜 ${q.nom} : étape suivante !`; toast(m); return m; }
function progresKill(mobId, rare, boss) {
  const out = [];
  for (const id in S.quetes) {
    const et = etapeCourante(id); if (!et) continue; const e = S.quetes[id]; let ok = false;
    if (et.type === "tuer" && et.mob === mobId && (!et.rare || rare)) ok = !et.depuis_village || S.depart === et.depuis_village;
    if (et.type === "tuer_rare" && rare) ok = true;
    if (et.type === "boss" && boss && (et.mob === mobId || (et.mob === "roi_slime" && mobId === "empereur_slime") || (et.mob === "krampus" && mobId === "krampus_dore"))) ok = true;
    if (ok) { e.compte++; if (e.compte >= et.nombre) out.push(avancer(id)); }
  }
  return out;
}
function progresCadeau() { for (const id in S.quetes) { const et = etapeCourante(id); if (et && et.type === "cadeau") { S.quetes[id].compte++; if (S.quetes[id].compte >= et.nombre) avancer(id); } } }
// Étapes "rapporter" : validées quand on parle au donneur ou au tableau du village
function essayerRapporter(id) { const et = etapeCourante(id); if (et && et.type === "rapporter" && hasItems(et.objets)) { takeItems(et.objets); avancer(id); return true; } return false; }
function textEtape(id) {
  const q = D.quetes[id], e = S.quetes[id]; if (!e) return ""; if (queteTerminee(id)) return "✅ À rendre";
  const et = q.etapes[e.etape], n = `(${e.etape + 1}/${q.etapes.length}) `;
  if (et.type === "tuer" || et.type === "boss") return n + `${et.texte || "Vaincre " + D.mobs[et.mob]?.nom} : ${e.compte}/${et.nombre}`;
  if (et.type === "tuer_rare") return n + `${et.texte || "Vaincre des monstres rares ✨"} : ${e.compte}/${et.nombre}`;
  if (et.type === "cadeau") return n + `${et.texte || "Ouvrir des cadeaux perdus"} : ${e.compte}/${et.nombre}`;
  if (et.type === "rapporter") return n + `${et.texte ? et.texte + " — " : ""}${recTxt(et.objets)}`;
  if (et.type === "parler") return n + `${et.texte || "Parler à " + D.habitants[et.pnj]?.nom} (${D.habitants[et.pnj]?.nom})`;
  return n + (et.texte || "");
}
function rendreQuete(id) {
  const q = D.quetes[id], R = q.recompense || {}, l = [`✅ Quête terminée : ${q.nom}`];
  if (q.consomme) takeItems(Object.fromEntries(Object.entries(q.consomme).filter(([k]) => qte(k))));
  if (R.or) { S.or += R.or; l.push(`🪙 +${R.or} or`); }
  if (R.flocons) { S.flocons += R.flocons; l.push(`❄️ +${R.flocons} flocons`); }
  for (const [k, n] of Object.entries(R.objets || {})) { addItem(k, n); l.push(`${O(k).emoji} ${O(k).nom} ×${n}`); }
  if (R.titre) { ajouterTitre(R.titre); l.push(`🏅 Titre obtenu : « ${R.titre} »`); }
  if (R.xp) { const xp = Math.round(R.xp * bonusEvent("xp")); l.push(`✨ +${xp} XP`); l.push(...gainXP(xp)); }
  S.quetesFaites[id] = q.quotidienne ? auj() : true; delete S.quetes[id];
  son("win"); fanfare("coffre"); majHUD(); sauver(true); return l.join("\n");
}
function ajouterTitre(t) { if (!S.titres.includes(t)) S.titres.push(t); S.titre = t; }
// Quêtes proposées par un habitant
function quetesDe(h) {
  if (h.quetes_chaine) { const c = h.quetes_chaine.filter(id => !S.quetesFaites[id]); return c.length ? [c[0]] : []; }
  if (h.quetes_du_jour) { const d = new Date(), j = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5); return [h.quetes_du_jour[j % h.quetes_du_jour.length]]; }
  return h.quete ? [h.quete] : [];
}
function etatPnj(p) { // pour le ❗ au-dessus des habitants
  if (p.role === "tableau") { for (const id in S.quetes) { const q = D.quetes[id]; if (q.village === p.village && (queteTerminee(id) || (etapeCourante(id)?.type === "rapporter" && hasItems(etapeCourante(id).objets)))) return "✅"; } return ""; }
  if (p.role !== "hab" || S.pnj.bloques[p.id] === auj()) return "";
  for (const id in S.quetes) { const et = etapeCourante(id); if (et && et.type === "parler" && et.pnj === p.id) return "💬"; }
  const h = D.habitants[p.id]; if (!h) return "";
  for (const id of quetesDe(h)) {
    if (S.quetes[id]) { if (queteTerminee(id) || (etapeCourante(id)?.type === "rapporter" && hasItems(etapeCourante(id).objets))) return "✅"; }
    else if (queteDispo(id) && niveauOk(D.quetes[id])) return D.quetes[id].histoire ? "⭐" : "❗";
  }
  return "";
}

// ---------------------------------------------------------------- INTERACTIONS
function interagir() {
  if (enCombat || uiOuverte || transit) return; const c = cible(); if (!c) return;
  if (c.spot) return cueillir(c.spot);
  if (c.porte) return entrerBat(c.porte);
  if (c.lapin) return dire("🐇 Le lapin blanc", "Un lapin blanc aux yeux rouges te fixe... puis il file vers une brume argentée qui n'était pas là il y a un instant.", [["🌫️ Le suivre", () => { son("magie"); transition(() => entrerCarte("oublie", 2.5, 11.6), 900); }], ["Rester ici", null]]);
  if (c.deco) { const d = c.deco;
    if (d.k === "coffre") return ouvrirCoffre(d);
    if (d.k === "calendrier") return ouvrirAvent();
    if (d.k === "livres") return ouvrirGrimoire(true);
    return dire(d.k === "statue" ? "🗿 Statue" : "🪧 Panneau", d.texte || "..."); }
  const p = c.pnj;
  if (p.role === "tableau") return ouvrirTableau(p.village);
  if (p.role === "feu") { const s = st(); return dire("🔥 Feu de camp", `Tu te réchauffes près du feu. Ici, au village, tu récupères ${Math.round(D.config.regeneration.village.pourcent)} % de tes HP et MP toutes les ${D.config.regeneration.village.minutes} minutes.\nHP ${S.hp}/${s.hpMax} · MP ${S.mp}/${s.mpMax}`); }
  if (p.role === "service") return menuServices(p, () => dire(p.nom, p.texte || "..."));
  if (p.role === "hab") { if (tutoParler(p)) return; if (p.services) return menuServices(p, () => parlerHab(p)); return parlerHab(p); }
}
function menuServices(p, parler) {
  const L = { marche: ["🛒 Marché", () => ouvrirMarche(villageIci() || "firstia")], forge: ["🔨 Forge", () => ouvrirForge(p)], hopital: ["💖 Soins express", () => soinsExpress(p)], auberge: ["🛏️ Dormir", () => dormir(p)], grimoire: ["📖 Grimoire", () => ouvrirGrimoire(true)], oracle: ["🔄 Redistribuer mes points", () => respec(p)], classe: ["🎓 Changer de classe", () => ouvrirChangeClasse(p)], sac: ["🎒 Agrandir mon sac", () => ouvrirSacUp(p)], noel: ["🎄 Marché de Noël", () => ouvrirMarcheNoel()], krampus: ["👹 Le Grand Krampus", infoBossMondial] };
  const ch = (p.services || []).map(k => L[k]); const e = etatPnj(p);
  dire(p.nom, p.texte || D.habitants[p.id]?.presentation || "Que puis-je pour toi ?", [...ch, [`💬 Discuter${e ? " " + e : ""}`, parler], ["Au revoir", null]]);
}
function parlerHab(p) {
  const h = D.habitants[p.id], nom = `${h.emoji || ""} ${h.nom}`;
  if (S.pnj.bloques[p.id] === auj()) return dire(nom, "« ... »\n(Cet habitant ne veut plus te parler aujourd'hui. Reviens demain.)");
  if (h.pickpocket && S.classe !== "voleur" && chance(h.pickpocket) && S.niv >= 3) return pickpocket(p, h, nom);
  if (p.barde) for (let i = 0; i < 6; i++) emettre("note", p.x + rnd(-.5, .5), p.y - 1, { vy: -rnd(.4, .8), vx: rnd(-.4, .4), vie: 1.6, txt: "♪" });
  for (const id in S.quetes) { const et = etapeCourante(id); if (et && et.type === "parler" && et.pnj === p.id) return dialogueChoix(nom, et.dialogue, bon => { if (bon) avancer(id); else bloquerPnj(p.id); sauver(true); }); }
  const services = p.id === "pimprenelle" && noelActif() ? [["🎄 Marché de Noël", ouvrirMarcheNoel]] : p.id === "pere_hiver" && noelActif() ? [["👹 Le Grand Krampus", infoBossMondial]] : [];
  for (const id of quetesDe(h)) {
    if (!S.quetes[id]) continue; const q = D.quetes[id];
    essayerRapporter(id);
    if (queteTerminee(id)) return seq(nom, [q.fin || "« Merci, du fond du cœur ! »", rendreQuete(id)]);
    return dire(nom, (h.pendant || "« Alors, où en es-tu ? »") + "\n\n📜 " + q.nom + "\n" + textEtape(id), [["OK", null], ...services]);
  }
  const offre = quetesDe(h).find(queteDispo);
  if (offre) { const q = D.quetes[offre];
    if (!niveauOk(q)) return dialogueChoix(nom, h.dialogue, null, () => toast(`🔒 ${h.nom} aura une quête pour toi au niveau ${q.niveau}.`));
    const prop = (h.propositions && h.propositions[offre]) || h.proposition;
    return dialogueChoix(nom, prop, bon => { if (bon) { accepter(offre); if (q.intro) setTimeout(() => toast(q.intro.slice(0, 140)), 300); } else bloquerPnj(p.id); });
  }
  if (services.length) return dire(nom, h.dialogue?.texte || h.presentation, [...(h.dialogue?.choix || []).map(c => [c.label, () => dire(nom, c.reponse)]), ...services]);
  dialogueChoix(nom, h.dialogue || { texte: h.presentation || "...", choix: [] });
}
function pickpocket(p, h, nom) {
  const PP = D.config.pnj; S.pnj.enfuis[p.id] = auj(); let msg;
  const tas = Object.keys(S.inv).filter(k => O(decoder(k).id).type !== "equipement" && !O(k).unique && !O(k).secret);
  if (S.or > 20 && (chance(55) || !tas.length)) { const v = Math.min(PP.vol_or_max, Math.ceil(S.or * PP.vol_or_pct / 100)); S.or -= v; msg = `💸 ${h.nom} t'a volé ${v} or !`; }
  else if (tas.length) { const k = tas[rint(0, tas.length - 1)], n = Math.min(qte(k), rint(1, PP.vol_objets_max)); takeItems({ [k]: n }); msg = `💸 ${h.nom} t'a volé ${O(k).emoji} ${O(k).nom} ×${n} !`; }
  else msg = `${h.nom} fouille tes poches... rien à prendre !`;
  son("coin"); majHUD(); sauver(true);
  dire(nom, (h.dialogue?.texte || "« Hé, l'ami ! »") + "\n\n...Pendant que tu parles, une main se glisse dans ta bourse.", [["Hé !", () => toast(msg + " (il a filé jusqu'à demain)")]]);
}
function cueillir(s) {
  avancerTuto("cueillir");
  spots.splice(spots.indexOf(s), 1); const R = D.regions[map.region];
  if (s.kind === "riviere") {
    const RV = R.riviere || {};
    if (chance(RV.embuscade_serpent || 0)) { toast("🐍 Un serpent jaillit de l'eau !"); const sm = { type: RV.embuscade_mob || "serpent", rare: false, x: P.x + .9, y: P.y + .2, ox: P.x, oy: P.y, vx: 0, vy: 0, t: 0, anim: 0, face: 1, alerte: 0, apparition: .3 }; mobs.push(sm); initMob(sm); provoquer(sm); }
    else { const k = pickW(RV.pierres || { rien: 1 }); if (k === "rien") toast("💧 Rien que des cailloux..."); else { const n = chance(RV.chance_double || 0) ? 2 : 1; const g = ramasser(k, n); son("pick"); if (g) toast(`${O(k).emoji} Tu trouves : ${O(k).nom}${g > 1 ? " ×" + g : ""} !`); } }
    setTimeout(() => map && map.riviere && spawnSpot("riviere"), 40000);
  } else {
    const got = []; for (const c of R.cueillette || []) if (chance(c.chance)) { const n = rint(c.min, c.max), g = ramasser(c.objet, n); if (g) got.push(`${O(c.objet).emoji} ${O(c.objet).nom} ×${g}`); }
    son("pick"); toast(got.length ? "🌿 Cueillette : " + got.join(", ") : "🌿 Rien d'intéressant ici.");
    const id = map.id; setTimeout(() => map && map.id === id && spawnSpot("herbe"), 45000);
  }
  majHUD(); sauver(true);
}
function ouvrirCoffre(d) {
  if (S.coffres[d.id]) return toast("📦 Le coffre est vide.");
  S.coffres[d.id] = true; const c = d.contenu, l = [];
  if (c.or) { S.or += c.or; l.push(`🪙 ${c.or} or`); }
  for (const k in c.items || {}) { addItem(k, c.items[k]); l.push(`${O(k).emoji} ${O(k).nom} ×${c.items[k]}`); }
  son("coffre"); fanfare("coffre"); for (let i = 0; i < 14; i++) emettre("eclat", d.x + .5 + rnd(-.4, .4), d.y + .3, { vx: rnd(-1, 1), vy: -rnd(1, 2.2), vie: 1, c: "#ffd76a" });
  majHUD(); sauver(true); dire("📦 Coffre", "Tu trouves :\n" + l.join("\n"));
}
function soinsExpress(p) {
  const prix = D.config.hopital_express_par_niveau * S.niv, s = st();
  if (S.hp >= s.hpMax && S.mp >= s.mpMax) return dire(p.nom, "« Tu es en pleine forme ! Ici, au village, tu récupères aussi tout seul avec le temps. »");
  dire(p.nom, `« Des soins express ? ${prix} or, et tu repars comme neuf. Sinon, repose-toi au village : tu récupères ${D.config.regeneration.firstia.pourcent} % toutes les ${D.config.regeneration.firstia.minutes} minutes à Firstia. »`, [[`💖 Soins (${prix} 🪙)`, () => { if (S.or < prix) return toast("Pas assez d'or."); S.or -= prix; S.hp = s.hpMax; S.mp = s.mpMax; son("soin"); for (let i = 0; i < 12; i++) emettre("eclat", P.x + rnd(-.5, .5), P.y - rnd(0, 1.2), { vy: -rnd(.5, 1), vie: 1, c: "#8fe39a" }); majHUD(); sauver(true); }], ["Non merci", null]]);
}
function dormir(p) {
  const prix = 10 + S.niv * 3;
  dire(p.nom, `« Un lit pour la nuit ? ${prix} or. HP et MP au maximum, et ton arme est aiguisée au matin. »`, [[`🛏️ Dormir (${prix} 🪙)`, () => { if (S.or < prix) return toast("Pas assez d'or."); S.or -= prix; son("nuit"); transition(() => { const s = st(); S.hp = s.hpMax; S.mp = s.mpMax; S.tranchantUse = 0; majHUD(); sauver(true); toast("😴 Tu as bien dormi !"); }, 900); }], ["Non merci", null]]);
}
function respec(p) {
  const prix = S.niv < 10 ? 0 : S.niv * 40, rendu = Object.values(S.base).reduce((a, b) => a + b, 0);
  if (!rendu) return dire(p.nom, "« Tes points sont encore libres. Place-les dans ton profil (☰). »");
  dire(p.nom, `« Je peux libérer tes ${rendu} points de stats pour ${prix ? prix + " or" : "rien"}. »`, [["✨ Oui", () => { if (S.or < prix) return toast("Pas assez d'or."); S.or -= prix; S.base = { FOR: 0, VIT: 0, INT: 0, AGI: 0, END: 0 }; S.pts += rendu; limiterVie(); son("magie"); sauver(true); toast(`🔄 ${rendu} points libérés !`); }], ["Non", null]]);
}
function ouvrirCadeau(auto) {
  const C2 = D.config.noel.cadeau, t = pickW(Object.fromEntries(C2.contenu.map((c, i) => [i, c.poids]))), c = C2.contenu[t]; let txt;
  const n = rint(c.min || 1, c.max || 1);
  if (c.type === "flocons") { S.flocons += n; txt = `❄️ ${n} flocons`; }
  else if (c.type === "or") { S.or += n; txt = `🪙 ${n} or`; }
  else if (c.type === "pierre") { const k = ["pierre_eau", "pierre_foret", "pierre_air"][rint(0, 2)]; addItem(k, n); txt = `${O(k).emoji} ${O(k).nom}`; }
  else { addItem(c.objet, n); txt = `${O(c.objet).emoji} ${O(c.objet).nom} ×${n}`; }
  S.cadeaux++; progresCadeau(); toast(`🎁 Cadeau perdu ouvert : ${txt}`); son("coffre");
}
function infoBossMondial() {
  const B = D.config.noel.boss_mondial, hp = Math.round(B.hp / 10), fait = Math.min(hp, S.bossMondial || 0), fini = S.quetesFaites.boss_mondial;
  dire("👹 " + B.nom.replace(/^\S+\s/, ""), `Le Grand Krampus perd des HP à chaque monstre que tu bats pendant Noël (les HP du monstre vaincu).\n\n❤️ ${hp - fait} / ${hp} HP restants${fini ? "\n\n✅ Tu l'as déjà vaincu cette année !" : ""}\n\n(Dans le bot, tous les joueurs se partagent ses ${B.hp} HP. Ici, tu le combats seul : il a 10 fois moins de HP.)`);
}
function verifierBossMondial() {
  if (!noelActif() || S.quetesFaites.boss_mondial) return; const B = D.config.noel.boss_mondial;
  if ((S.bossMondial || 0) >= B.hp / 10) { S.quetesFaites.boss_mondial = true; const R = B.recompense; S.flocons += R.flocons || 0; for (const [k, n] of Object.entries(R.objets || {})) addItem(k, n); if (R.titre) ajouterTitre(R.titre); setTimeout(() => dire("👹 Le Grand Krampus est tombé !", `Récompense : ❄️ ${R.flocons} flocons, ${Object.entries(R.objets || {}).map(([k, n]) => O(k).nom + " ×" + n).join(", ")}\n🏅 Titre : « ${R.titre} »`), 500); }
}
// Calendrier de l'Avent (une case par jour du 1er au 24 décembre)
function ouvrirAvent() {
  const A = D.config.noel.avent, d = new Date(), j = d.getMonth() === 11 ? d.getDate() : 0;
  if (!noelActif() || !j) return dire("📅 Calendrier de l'Avent", "Le calendrier ne s'ouvre qu'en décembre.");
  let h = `<p class="muted">Une case par jour, du 1er au 24 décembre. Les jours passés peuvent encore être ouverts (le calendrier vient d'arriver dans le jeu).</p><div class="avent">`;
  for (let i = 1; i <= 24; i++) { const ouvert = S.avent[i], dispo = i <= j && !ouvert; h += `<button class="btn ${ouvert ? "" : dispo ? "g" : ""}" data-av="${i}" ${dispo ? "" : "disabled"}>${ouvert ? "✅" : i <= j ? "🎁" : "🔒"}<br>${i}</button>`; }
  h += `</div><p class="muted">Les 24 cases : 🔱 Couteau Vorpalin + titre « Gardien de l'Avent ».</p>`;
  ouvrirPanel("📅 Calendrier de l'Avent", h);
  bind("button[data-av]", dd => {
    const i = +dd.av, c = A.cases[i - 1], l = []; S.avent[i] = true;
    if (c.flocons) { S.flocons += c.flocons; l.push(`❄️ ${c.flocons} flocons`); } if (c.or) { S.or += c.or; l.push(`🪙 ${c.or} or`); }
    for (const [k, n] of Object.entries(c.objets || {})) { addItem(k, n); l.push(`${O(k).emoji} ${O(k).nom} ×${n}`); }
    if (Object.keys(S.avent).length >= 24 && !S.quetesFaites.avent) { S.quetesFaites.avent = true; const SC = A.serie_complete; if (qte("couteau_vorpalin") || S.equip.arme?.id === "couteau_vorpalin") { S.or += SC.si_deja.or; l.push(`🪙 ${SC.si_deja.or} or (série complète)`); } else { for (const [k, n] of Object.entries(SC.objets)) addItem(k, n); l.push("🔱 Couteau Vorpalin (série complète) !"); } ajouterTitre(SC.titre); }
    son("coffre"); sauver(true); majHUD(); fermerPanel(); dire(`📅 Case du ${i} décembre`, l.join("\n"));
  });
}
// ---------------------------------------------------------------- PANNEAUX
function ouvrirPanel(titre, html, tabs) {
  uiOuverte = true; $("panel").classList.remove("hidden"); $("ptitle").textContent = titre; $("pbody").innerHTML = html; $("pbody").scrollTop = 0;
  const pt = $("ptabs"); if (tabs) { pt.classList.remove("hidden"); pt.innerHTML = ""; for (const [lab, fn, on] of tabs) { const b = document.createElement("button"); b.textContent = lab; if (on) b.className = "on"; b.onclick = fn; pt.appendChild(b); } } else pt.classList.add("hidden");
}
function fermerPanel() { $("panel").classList.add("hidden"); uiOuverte = !$("dlg").classList.contains("hidden"); majHUD(); }
function bind(sel, fn) { $("pbody").querySelectorAll(sel).forEach(b => b.onclick = () => fn(b.dataset)); }
const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ligne = (titre, sous, boutons = "") => `<div class="row"><div class="t">${txtJeu(titre)}${sous ? `<small>${txtJeu(sous)}</small>` : ""}</div>${boutons}</div>`;
function descObj(id) {
  const o = O(id), t = [];
  if (o.niveau) t.push(`niv. ${o.niveau}`); if (o.classes && !o.classes.includes("toutes")) t.push(o.classes.map(c => D.classes[c]?.nom || c).join("/"));
  if (o.atk) t.push(`+${o.atk} ATK`); if (o.matk) t.push(`+${o.matk} ATK mag.`); if (o.def) t.push(`+${o.def} DEF`); if (o.res) t.push(`+${o.res} RES`); if (o.hp) t.push(`+${o.hp} HP`); if (o.mp) t.push(`+${o.mp} MP`);
  for (const [k, v] of Object.entries(o.bonus || {})) t.push(`+${v} ${k}`);
  const ef = o.effets || {}, duree = n => fmtS((n || 3) * 1.5);
  if (ef.crit_bonus) t.push(`+${ef.crit_bonus} % critique`); if (ef.esquive_bonus) t.push(`+${ef.esquive_bonus} % esquive`); if (ef.blocage) t.push(`🛡️ ${ef.blocage} % de chance de bloquer un coup de face`);
  if (ef.poison_chance) t.push(`☠️ ${ef.poison_chance} % de chance d'empoisonner (${ef.poison} dégâts toutes les 1,5 s pendant ${duree(ef.duree)} s)`);
  if (ef.saignement_chance) t.push(`🩸 ${ef.saignement_chance} % de chance de faire saigner (${ef.saignement} dégâts toutes les 1,5 s pendant ${duree(ef.duree)} s)`);
  if (ef.regen) t.push(`💚 +${ef.regen} HP toutes les 1,5 s en combat`); if (ef.soins_bonus) t.push(`+${ef.soins_bonus} % de soins`); if (ef.resist_poison) t.push(`-${ef.resist_poison} % de dégâts de poison`);
  if (ef.tranche_destin) t.push(`🔱 ${ef.tranche_destin} % de chance de vaincre un monstre d'un coup (sauf boss)`); if (ef.atk_par_5_niveaux) t.push(`+${ef.atk_par_5_niveaux} ATK tous les 5 niveaux`); if (ef.chance_village) t.push("🐇 le lapin blanc apparaît plus souvent");
  if (o.arme_type) t.push(`${D.armes.types[o.arme_type]?.emoji || ""} ${D.armes.types[o.arme_type]?.nom || ""}`); if (o.tranchant) t.push("tranchant " + o.tranchant.map((n, i) => n ? D.couleursTranchant[i].emoji + n : "").join(""));
  if (o.emplacements) t.push(`📖 ${o.emplacements} sort(s)`);
  if (o.competences) t.push("✨ " + o.competences.map(c => `${D.competences[c.id]?.nom || c.id} (niv. ${c.niveau})`).join(", "));
  const e = o.effet || {}; if (e.soin_pct) t.push(`soigne ${e.soin_pct} %${e.soin_min ? " (min " + e.soin_min + ")" : ""}`); if (e.mana_pct) t.push(`rend ${e.mana_pct} % MP`); if (e.antidote) t.push("soigne le poison et protège 30 s");
  if (e.buff_atk) t.push(`+${e.buff_atk} % ATK pendant ${fmtS((e.duree || 3) * TOUR)} s`); if (e.huile) t.push(`tes coups ont ${e.huile.chance} % de chance d'empoisonner (${e.huile.poison} dégâts toutes les 1,5 s pendant ${fmtS(e.huile.duree * 1.5)} s), pour les ${e.huile.combats} prochains monstres vaincus`); if (e.sac_bonus) t.push(`+${e.sac_bonus} places de sac pour toujours`);
  if (o.type === "consommable" && o.effet && !e.sac_bonus) t.push("🧪 utilisable en combat avec le bouton vert");
  if (o.description && (!t.length || o.type !== "equipement")) t.push(o.description);
  return t.join(" · ");
}

// ----- Marché du jour (5 objets tirés chaque jour dans la liste du village)
function stockDuJour(cle, liste, nb) {
  const j = jourMarche(); if (S.marche[cle]?.jour === j) return S.marche[cle].items;
  const pool = { ...liste }, items = {};
  for (let i = 0; i < nb && Object.keys(pool).length; i++) { const k = pickW(Object.fromEntries(Object.entries(pool).map(([a, b]) => [a, b.poids]))); const it = pool[k]; delete pool[k]; if (!D.objets[k] || O(k).indisponible) { i--; continue; } items[k] = { prix: it.prix, reste: rint(it.stock[0], it.stock[1]) }; }
  S.marche[cle] = { jour: j, items }; sauver(true); return items;
}
function ouvrirMarche(v, mode = "acheter") {
  const V = D.villagesL[v]; if (!V || !V.marche) return toast("Pas de marchand ici.");
  const items = stockDuJour(v, V.marche.objets, D.config.marche.nb_objets);
  const tabs = [["🛒 Acheter", () => ouvrirMarche(v, "acheter"), mode === "acheter"], ["💰 Vendre", () => ouvrirMarche(v, "vendre"), mode === "vendre"]];
  let h = `<div class="muted">${V.marchand} · 🪙 ${S.or} or · Nouveau stock chaque jour</div>`;
  if (mode === "acheter") for (const [k, it] of Object.entries(items)) { const o = O(k); h += ligne(`${o.emoji} ${o.nom} <span class="muted">×${it.reste} en stock</span>`, `${descObj(k)} · tu en as ${qte(k)}`, `<button class="btn g" data-id="${k}" data-n="1" ${S.or < it.prix || !it.reste ? "disabled" : ""}>${it.prix} 🪙</button>`); }
  else { const ids = Object.keys(S.inv).filter(k => { const o = O(decoder(k).id); return S.inv[k] > 0 && !o.unique && !o.secret && (o.vente || 0) > 0; });
    if (!ids.length) h += `<p class="muted">Rien à vendre.</p>`;
    for (const k of ids.sort()) { const o = O(decoder(k).id); h += ligne(`${nomObj(k)} ×${S.inv[k]}`, `${o.vente} 🪙 l'unité`, `<button class="btn" data-id="${k}" data-n="1">Vendre 1</button><button class="btn" data-id="${k}" data-n="all">Tout</button>`); } }
  ouvrirPanel(V.nom + " — Marché", h, tabs);
  bind("button[data-id]", d => {
    if (mode === "acheter") { const it = items[d.id]; if (!it || !it.reste || S.or < it.prix) return; S.or -= it.prix; it.reste--; addItem(d.id); toast(`Acheté : ${nomObj(d.id)}`); }
    else { const n = d.n === "all" ? S.inv[d.id] : 1, o = O(decoder(d.id).id); S.or += o.vente * n; takeItems({ [d.id]: n }); toast(`Vendu : ${nomObj(d.id)} ×${n} (+${o.vente * n} 🪙)`); }
    son("coin"); sauver(true); majHUD(); ouvrirMarche(v, mode);
  });
}
function ouvrirMarcheNoel() {
  if (!noelActif()) return toast("Le marché de Noël est fermé.");
  const M = D.config.noel.marche, items = stockDuJour("noel", sansInfo(M.objets), M.nb_objets);
  let h = `<div class="muted">Payé en flocons : ❄️ ${S.flocons}. Les flocons se gagnent en battant des monstres pendant Noël (×3 sur les créatures de Noël).</div>`;
  for (const [k, it] of Object.entries(items)) { const o = O(k); h += ligne(`${o.emoji} ${o.nom} <span class="muted">×${it.reste}</span>`, descObj(k), `<button class="btn g" data-id="${k}" ${S.flocons < it.prix || !it.reste ? "disabled" : ""}>${it.prix} ❄️</button>`); }
  ouvrirPanel("🎄 Marché de Noël", h);
  bind("button[data-id]", d => { const it = items[d.id]; if (!it.reste || S.flocons < it.prix) return; S.flocons -= it.prix; it.reste--; addItem(d.id); son("coin"); toast(`Acheté : ${nomObj(d.id)}`); sauver(true); majHUD(); ouvrirMarcheNoel(); });
}
// ----- Forge : fabriquer, faire évoluer une arme (arbre), améliorer (+1 à +5)
function ouvrirForge(p, onglet = "fab") {
  const tabs = [["🔨 Fabriquer", () => ouvrirForge(p, "fab"), onglet === "fab"], ["🌳 Évoluer", () => ouvrirForge(p, "evo"), onglet === "evo"], ["✨ Améliorer", () => ouvrirForge(p, "amel"), onglet === "amel"]];
  let h = `<div class="muted">🪙 ${S.or} or</div>`; const R = D.recettes;
  if (onglet === "fab") {
    h += `<p class="muted">Les armes de classe se fabriquent à partir du niveau 10, une fois ta classe choisie. Ensuite, fais-les évoluer (onglet 🌳).</p>`;
    for (const [id, r] of Object.entries(R.forgeron)) {
      if (r.event === "noel" && !noelActif()) continue; if (r.classes && !r.classes.includes(S.classe)) continue; if (O(id).indisponible) continue;
      const bloq = r.quete && !S.quetesFaites[r.quete] ? `🔒 Quête requise : ${D.quetes[r.quete]?.nom || r.quete}` : S.niv < (r.niveau || 1) ? `🔒 Niveau ${r.niveau}` : "";
      const ok = !bloq && hasItems(r.objets) && S.or >= (r.or || 0);
      h += ligne(`${O(id).emoji} ${O(id).nom} ${etoiles(O(id).rarete)}`, `${descObj(id)}<br>${bloq || recTxt(r.objets) + " · 🪙 " + (r.or || 0)}`, `<button class="btn g" data-f="${id}" ${ok ? "" : "disabled"}>Forger</button>`);
    }
  }
  if (onglet === "evo") {
    const armes = []; if (S.equip.arme) armes.push(["eq", S.equip.arme.id, S.equip.arme.plus]); for (const k of Object.keys(S.inv)) { const { id, plus } = decoder(k); if (O(id).slot === "arme" && R.arbres[id]) armes.push(["inv:" + k, id, plus]); }
    let n = 0;
    for (const [src, id, plus] of armes) for (const ev of R.arbres[id] || []) { if (O(ev.vers).indisponible) continue; n++;
      const ok = hasItems(ev.objets) && S.or >= ev.or;
      h += ligne(`${O(id).emoji} ${O(id).nom}${plus ? " +" + plus : ""} ➜ ${O(ev.vers).emoji} ${O(ev.vers).nom} ${etoiles(O(ev.vers).rarete)}${src === "eq" ? " <span class='muted'>(équipée)</span>" : ""}`, `${descObj(ev.vers)}<br>${recTxt(ev.objets)} · 🪙 ${ev.or}`, `<button class="btn g" data-e="${src}|${ev.vers}" ${ok ? "" : "disabled"}>Évoluer</button>`); }
    if (!n) h += `<p class="muted">Aucune arme à faire évoluer. Choisis ta classe au niveau 10 et forge une arme de base (r1).</p>`;
  }
  if (onglet === "amel") {
    const A = D.config.amelioration; h += `<p class="muted">+1 ATK (arme) ou +1 DEF (armure) par niveau, jusqu'à +${A.max}. Chance de réussite : ${A.niveaux.map(x => x.reussite + " %").join(", ")}. Un échec coûte les matériaux mais n'abîme pas l'objet.</p>`;
    const liste = []; for (const sl of SLOTS) if (S.equip[sl] && sl !== "grimoire") liste.push(["eq:" + sl, S.equip[sl].id, S.equip[sl].plus || 0]);
    for (const k of Object.keys(S.inv)) { const { id, plus } = decoder(k); if (O(id).type === "equipement" && O(id).slot !== "grimoire") liste.push(["inv:" + k, id, plus]); }
    for (const [src, id, plus] of liste) { const nv = A.niveaux[plus];
      h += ligne(`${O(id).emoji} ${O(id).nom}${plus ? " +" + plus : ""}${src.startsWith("eq") ? " <span class='muted'>(équipé)</span>" : ""}`, nv ? `➜ +${plus + 1} · ${recTxt(nv.objets)} · 🪙 ${nv.or} · ${nv.reussite} %` : "✅ Niveau maximum", nv ? `<button class="btn g" data-a="${src}" ${hasItems(nv.objets) && S.or >= nv.or ? "" : "disabled"}>Améliorer</button>` : ""); }
    if (!liste.length) h += `<p class="muted">Aucun équipement.</p>`;
  }
  ouvrirPanel("🔨 " + p.nom, h, tabs);
  bind("button[data-f]", d => { const r = R.forgeron[d.f]; if (!hasItems(r.objets) || S.or < (r.or || 0)) return; takeItems(r.objets); S.or -= r.or || 0; addItem(d.f); forgeFx(); toast(`🔨 Forgé : ${O(d.f).nom} (dans ton inventaire)`); sauver(true); ouvrirForge(p, "fab"); });
  bind("button[data-e]", d => { const [src, vers] = d.e.split("|"); let id, plus; if (src === "eq") ({ id, plus } = S.equip.arme); else ({ id, plus } = decoder(src.slice(4)));
    const ev = (R.arbres[id] || []).find(x => x.vers === vers); if (!ev || !hasItems(ev.objets) || S.or < ev.or) return; takeItems(ev.objets); S.or -= ev.or;
    if (src === "eq") { if (verifierEquip(vers)) { S.equip.arme = null; addItem(encoder(vers, plus)); toast(`🌳 ${O(vers).nom} : rangée dans ton inventaire (${verifierEquip(vers)})`); } else { S.equip.arme = { id: vers, plus }; S.tranchantUse = 0; toast(`🌳 Ton arme devient : ${O(vers).nom} !`); } }
    else { takeItems({ [src.slice(4)]: 1 }); addItem(encoder(vers, plus)); toast(`🌳 Nouvelle arme : ${O(vers).nom}`); }
    forgeFx(); limiterVie(); sauver(true); ouvrirForge(p, "evo"); });
  bind("button[data-a]", d => { const A = D.config.amelioration; let id, plus, eq = d.a.startsWith("eq:"); if (eq) ({ id, plus } = S.equip[d.a.slice(3)]); else ({ id, plus } = decoder(d.a.slice(4))); plus = plus || 0;
    const nv = A.niveaux[plus]; if (!nv || !hasItems(nv.objets) || S.or < nv.or) return; takeItems(nv.objets); S.or -= nv.or;
    if (!chance(nv.reussite)) { son("ko"); toast(`💥 Échec de l'amélioration (${nv.reussite} %)... Les matériaux sont perdus.`); }
    else { if (eq) S.equip[d.a.slice(3)].plus = plus + 1; else { takeItems({ [d.a.slice(4)]: 1 }); addItem(encoder(id, plus + 1)); } forgeFx(); toast(`✨ ${O(id).nom} +${plus + 1} !`); }
    limiterVie(); sauver(true); ouvrirForge(p, "amel"); });
}
function forgeFx() { son("lvl"); for (let i = 0; i < 14; i++) emettre("etincelle", P.x + rnd(-.6, .6), P.y - rnd(.2, 1.2), { vy: -rnd(.6, 1.6), vx: rnd(-1, 1), vie: rnd(.5, 1) }); }
function ouvrirSacUp(p) {
  const SA = D.config.sac_a_dos, nv = SA.niveaux[S.sacNiv || 0];
  let h = `<p>🎒 Ton sac d'expédition : <b>${placesSac()} places</b>. Hors des villages, tout ton butin va dans ce sac (1 objet = 1 place, l'or ne prend pas de place). Il se vide tout seul quand tu entres dans un village. Si tu es K.O., tu perds ${D.config.ko.perte_loot} % de son contenu !</p>`;
  if (nv) h += ligne(`➜ ${nv.nom} : ${nv.places} places`, `${recTxt(nv.objets)} · 🪙 ${nv.or}`, `<button class="btn g" data-s="1" ${hasItems(nv.objets) && S.or >= nv.or ? "" : "disabled"}>Améliorer</button>`); else h += `<p class="muted">✅ Ton sac est au maximum pour le Monde 1.</p>`;
  ouvrirPanel("🎒 Sac d'expédition", h);
  bind("button[data-s]", () => { takeItems(nv.objets); S.or -= nv.or; S.sacNiv = (S.sacNiv || 0) + 1; son("lvl"); toast(`🎒 ${nv.nom} : ${placesSac()} places !`); sauver(true); ouvrirSacUp(p); });
}
// ----- Tableau des quêtes d'un village
function ouvrirTableau(v) {
  const V = D.villagesL[v], max = D.config.quetes_max_firstia;
  const actives = Object.keys(S.quetes).filter(id => D.quetes[id].village === v), nbLimite = actives.filter(id => !D.quetes[id].pnj).length;
  let h = `<p class="muted">Quêtes de ${V.nom} : ${nbLimite}/${max} en cours (les quêtes des habitants ne comptent pas). Les quêtes quotidiennes reviennent chaque jour à minuit.</p>`;
  for (const id of actives) { const q = D.quetes[id]; const pret = queteTerminee(id) || (etapeCourante(id)?.type === "rapporter" && hasItems(etapeCourante(id).objets));
    h += ligne(`${q.nom}`, `${textEtape(id)}`, `<button class="btn ${pret ? "g" : ""}" data-r="${id}" ${pret ? "" : "disabled"}>${pret ? "Rendre" : "En cours"}</button><button class="btn r" data-x="${id}">✕</button>`); }
  h += `<h3>Disponibles</h3>`; let n = 0;
  for (const q of V.quetes || []) { if (q.secret && q.condition_objet && !qte(q.condition_objet) && !S.quetes[q.id]) continue; if (S.quetes[q.id]) continue; n++;
    const fait = q.quotidienne ? S.quetesFaites[q.id] === auj() : S.quetesFaites[q.id], R2 = q.recompense || {};
    const rec = [R2.xp && `✨ ${R2.xp} XP`, R2.or && `🪙 ${R2.or}`, ...Object.entries(R2.objets || {}).map(([k, m]) => `${O(k).emoji}×${m}`), R2.titre && `🏅 ${R2.titre}`].filter(Boolean).join(" · ");
    const etapes = q.etapes.map(e => e.type === "tuer" ? `${e.nombre} × ${e.rare ? (D.mobs[e.mob].rare?.nom || D.mobs[e.mob].nom) + " ✨" : D.mobs[e.mob].nom}${e.depuis_village ? ` (en partant de ${D.villagesL[e.depuis_village].nom})` : ""}` : e.type === "tuer_rare" ? `${e.nombre} monstres rares ✨` : e.type === "boss" ? `${D.mobs[e.mob].nom} ×${e.nombre}` : e.type === "rapporter" ? Object.entries(e.objets).map(([k, m]) => `${O(k).emoji} ${O(k).nom} ×${m}`).join(", ") : e.texte || "").join(" ➜ ");
    const btn = fait ? `<span>✅</span>` : S.niv < (q.niveau || 1) ? `<span class="muted">🔒 niv. ${q.niveau}</span>` : `<button class="btn" data-a="${q.id}" ${nbLimite >= max ? "disabled" : ""}>Accepter</button>`;
    h += ligne(`${q.nom}${q.quotidienne ? " <span class='muted'>(quotidienne)</span>" : ""}`, `${etapes}<br>${rec}`, btn); }
  if (!n) h += `<p class="muted">Rien de plus pour l'instant.</p>`;
  ouvrirPanel("📜 Tableau des quêtes — " + V.nom, h);
  bind("button[data-a]", d => { if (nbLimite >= max) return; accepter(d.a); const q = D.quetes[d.a]; if (q.intro) toast(q.intro.slice(0, 150)); ouvrirTableau(v); });
  bind("button[data-x]", d => dire("📜 Abandonner", `Abandonner « ${D.quetes[d.x].nom} » ? La progression sera perdue.`, [["Oui", () => { delete S.quetes[d.x]; sauver(true); ouvrirTableau(v); }], ["Non", () => ouvrirTableau(v)]]));
  bind("button[data-r]", d => { const id = d.r; while (!queteTerminee(id) && essayerRapporter(id)); if (!queteTerminee(id)) { sauver(true); return ouvrirTableau(v); }
    const q = D.quetes[id]; if (q.consomme && !hasItems(q.consomme)) return toast("❌ Il te faut encore : " + recTxt(q.consomme)); fermerPanel(); seq("📜 " + V.nom, [rendreQuete(id), q.fin], () => ouvrirTableau(v)); });
}
// ----- Grimoire (Mage) : placer les sorts appris, dans un village avec bibliothèque
function ouvrirGrimoire(biblio) {
  if (S.classe !== "mage") return dire("📚 Bibliothèque", "Des grimoires couverts de poussière... Seul un Mage peut y apprendre à ranger ses sorts.");
  const cap = capaciteGrimoire(); if (!cap) return dire("📚 Bibliothèque", "Il te faut un grimoire équipé (il se fabrique ou se trouve) pour y placer des sorts.");
  const sl = S.grimoire.sorts = (S.grimoire.sorts || []).slice(0, cap); while (sl.length < cap) sl.push(null);
  let h = `<p class="muted">${O(S.equip.grimoire.id).nom} : ${cap} emplacement(s). Placer un sort dans un emplacement vide est gratuit ; remplacer un sort coûte ${D.config.grimoire.prix_changement} or.${biblio ? "" : " (Seulement dans un village avec bibliothèque.)"}</p>`;
  sl.forEach((id, i) => h += ligne(`📖 Emplacement ${i + 1} : ${id ? D.sorts[id].nom : "<i>vide</i>"}`, id ? D.sorts[id].description : ""));
  h += `<h3>Sorts appris</h3>`;
  for (const id of S.sorts) { const so = D.sorts[id]; h += ligne(`${so.nom} <span class="muted">niv. ${so.niveau} · ${so.mp} MP${so.effet && Object.keys(so.effet).length ? " · recharge " + fmtS(recharge(so)) + " s" : ""}</span>`, so.description, biblio && !sl.includes(id) ? `<button class="btn g" data-p="${id}">Placer</button>` : sl.includes(id) ? "✅" : ""); }
  if (!S.sorts.length) h += `<p class="muted">Aucun sort. Les sorts s'apprennent avec des parchemins (butin rare, quêtes de la Ville des Magiciens).</p>`;
  ouvrirPanel("📖 Grimoire", h);
  bind("button[data-p]", d => { const vide = sl.indexOf(null);
    if (vide >= 0) { sl[vide] = d.p; sauver(true); toast("📖 Sort placé !"); return ouvrirGrimoire(biblio); }
    dire("📖 Grimoire", `Remplacer quel sort ? (${D.config.grimoire.prix_changement} or)`, [...sl.map((id, i) => [`${i + 1}. ${D.sorts[id].nom}`, () => { if (S.or < D.config.grimoire.prix_changement) return toast("Pas assez d'or."); S.or -= D.config.grimoire.prix_changement; sl[i] = d.p; sauver(true); ouvrirGrimoire(biblio); }]), ["Annuler", null]]); });
}
// ----- Voyage (Carte du Monde ou sort de Téléportation)
function peutVoyager() { if (qte("carte_monde_1")) return "carte"; if (S.classe === "mage" && sortsGrimoire(false).some(x => x.id === "teleportation")) return "sort"; return null; }
function ouvrirVoyage() {
  const m = peutVoyager();
  if (!m) return dire("🗺️ Voyage", "Pour voyager d'un village à l'autre, il te faut la Carte du Monde 1 (le forgeron la fabrique pour ceux qui ont aidé Rashid, au Campement des Nomades) ou le sort de Téléportation.");
  if (!villageIci()) return dire("🗺️ Voyage", "On ne peut voyager que depuis un village.");
  let h = `<p class="muted">${m === "carte" ? "🗺️ Carte du Monde 1" : "🌀 Téléportation (20 MP)"} · Villages découverts :</p>`;
  for (const v of S.decouverts) h += ligne(D.villagesL[v].nom, D.villagesL[v].description, v === villageIci() ? "📍" : `<button class="btn g" data-v="${v}">Y aller</button>`);
  ouvrirPanel("🗺️ Voyage", h);
  bind("button[data-v]", d => { if (m === "sort") { if (S.mp < 20) return toast("Pas assez de MP."); S.mp -= 20; } const L2 = LIEUX_VILLAGES[d.v]; fermerPanel(); son("magie"); transition(() => entrerCarte(L2[0], L2[1], L2[2]), 900); });
}
// ----- Utiliser un objet hors combat
function utiliserObjet(cle) {
  const { id } = decoder(cle), o = O(id); if (!qte(cle)) return;
  if (o.type === "consommable" && enCombatAction()) return toast("⚔️ En plein combat ! Utilise le bouton 🧪 (et ⇄ pour changer d'objet).");
  if (o.type === "equipement") return equiper(cle);
  if (o.type === "outil") return ouvrirVoyage();
  if (o.type === "bourse") { const n = rint(o.or[0], o.or[1]); takeItems({ [cle]: 1 }); S.or += n; son("coin"); toast(`👛 +${n} or`); }
  else if (o.type === "sac_mystere") { const k = o.contenu[rint(0, o.contenu.length - 1)]; takeItems({ [cle]: 1 }); addItem(k); son("coffre"); toast(`${o.emoji} Tu trouves : ${nomObj(k)} !`); }
  else if (o.type === "cadeau") { takeItems({ [cle]: 1 }); ouvrirCadeau(); }
  else if (o.type === "parchemin") { const r = refusConso(o); if (r) return toast("❌ " + r); if (S.sorts.includes(o.sort)) return toast("Tu connais déjà ce sort."); takeItems({ [cle]: 1 }); S.sorts.push(o.sort); son("magie"); toast(`📜 Sort appris : ${D.sorts[o.sort].nom} ! Place-le dans ton grimoire (bibliothèque).`); }
  else if (o.type === "consommable") { const r = refusConso(o); if (r) return toast("❌ " + r); if (o.effet?.buff_atk) return toast("À utiliser en combat."); takeItems({ [cle]: 1 }); son("pick"); toast(`${o.emoji} ${o.nom} : ${appliquerConso(o, null)}`); }
  else return toast("Cet objet ne s'utilise pas.");
  majHUD(); sauver(true);
}
function choisirClasse(id) {
  const c = D.classes[id]; S.classe = id; S.armesDepart = S.armesDepart || []; if (!S.armesDepart.includes(id)) S.armesDepart.push(id);
  if (c.arme_depart) { if (S.equip.arme) addItem(encoder(S.equip.arme.id, S.equip.arme.plus)); S.equip.arme = { id: c.arme_depart, plus: 0 }; }
  son("lvl"); fanfare("niveau"); limiterVie(); sauver(true);
  dire("🎓 " + c.nom, `Tu es désormais ${c.nom} !\n${c.description}\n\nVa voir Brom, le forgeron de Firstia, pour forger ta première arme de classe. Chaque arme a ses propres compétences.`);
}
// ----- Menu principal
function ouvrirMenu(onglet = "profil") {
  avancerTuto("menu");
  const tabs = [["👤 Profil", "profil"], ["⚔️ Équipement", "equip"], ["🎒 Objets", "sac"], ["⚗️ Craft", "craft"], ["📜 Quêtes", "quetes"], ["📖 Bestiaire", "best"], ["⚙️", "opt"]].map(([l, k]) => [l, () => ouvrirMenu(k), onglet === k]);
  const s = st(); let h = "";
  if (onglet === "profil") {
    h += `<div><b>${esc(S.nom)}</b> — ${S.classe ? D.classes[S.classe].nom : "Sans classe"} · Niveau ${S.niv} · ${rang(S.niv)}${S.titre ? " · 🏅 " + S.titre : ""}</div><div class="muted">XP ${S.xp}/${xpPour(S.niv)} · 🪙 ${S.or}${noelActif() ? " · ❄️ " + S.flocons : ""} · Combats ${S.stats.combats} · K.O. ${S.stats.ko}</div>`;
    h += `<div class="statgrid"><div>❤️ HP ${S.hp}/${s.hpMax}</div><div>🔷 MP ${S.mp}/${s.mpMax}</div><div>⚔️ ATK ${s.atk}</div><div>🔮 ATK mag. ${s.matk}</div><div>🛡️ DEF ${s.def}</div><div>✨ RES ${s.res}</div><div>🎯 Critique ${s.crit} %</div><div>💨 Esquive auto ${Math.min(20, Math.floor(s.esquive / 2))} %</div><div>🏃 Vitesse +${Math.round(Math.min(.2, (s.initiative - 2) * .02) * 100)} %</div><div>🎒 Sac ${remplissageSac()}/${placesSac()}</div></div>`;
    if (!S.classe && S.niv >= D.config.paliers.classe) { h += `<h3>🎓 Choisis ta classe</h3>`; for (const [id, c] of Object.entries(D.classes)) h += ligne(c.nom, c.description, `<button class="btn g" data-cl="${id}">Choisir</button>`); }
    else if (!S.classe) h += `<p class="muted">🎓 Classe : au niveau ${D.config.paliers.classe}.</p>`;
    else h += `<p class="muted">🎓 Pour changer de classe : Maître Orion, au Sanctuaire de l'Éveil (Firstia).</p>`;
    h += `<h3>Points de stats : ${S.pts}</h3>`;
    const info = { FOR: `+${D.config.stats.FOR.atk} ATK`, VIT: `+${D.config.stats.VIT.hp} HP`, INT: "+1 ATK mag., +2 MP", AGI: "+1 % critique, +1 % esquive (la moitié en esquive automatique, max 20 %), +2 % de vitesse tous les 5 points", END: "+1 DEF, +1 RES tous les 2" };
    for (const k of ["FOR", "VIT", "INT", "AGI", "END"]) h += ligne(`<b>${k}</b> ${s[k]} <span class="muted">(${S.base[k]} placés)</span>`, info[k], `<button class="btn g" data-st="${k}" ${S.pts ? "" : "disabled"}>+1</button><button class="btn" data-st5="${k}" ${S.pts >= 5 ? "" : "disabled"}>+5</button>`);
    const comps = competencesArme(true); h += `<h3>Compétences de l'arme</h3>`;
    for (const c of comps) h += ligne(`${c.debloquee ? "" : "🔒 "}${c.nom} <span class="muted">(${c.mp} MP · recharge ${fmtS(recharge(c))} s)</span>`, `${c.description} · niveau ${c.niveauRequis}`);
    if (!comps.length) h += `<p class="muted">Ton arme n'a pas de compétence.</p>`;
    if (S.titres.length) { h += `<h3>🏅 Titres</h3>`; for (const t of S.titres) h += ligne(t, "", t === S.titre ? "✅" : `<button class="btn" data-ti="${esc(t)}">Porter</button>`); }
  }
  if (onglet === "equip") {
    for (const sl of SLOTS) { if (sl === "grimoire" && S.classe !== "mage") continue; if (sl === "accessoire2" && S.niv < D.config.paliers.accessoire_2) continue; const e = S.equip[sl];
      h += ligne(`${NOMS_SLOTS[sl]} : ${e ? nomObj(encoder(e.id, e.plus)) : "<i class='muted'>vide</i>"}`, e ? descObj(e.id) : "", e ? `<button class="btn" data-de="${sl}">Retirer</button>` : ""); }
    { const stl = styleArme(); h += `<p class="muted">⚔️ Combo : ${stl.coups.map((c, i) => i === stl.coups.length - 1 ? "★ " + c.nom : c.nom).join(" → ")}${stl.charge ? " · garde appuyé pour un coup chargé" : ""}<br>⏱️ Entre deux coups : ${fmtS(stl.delai)} s · pause après le combo : ${fmtS(stl.fin)} s</p>`; }
    const tr = tranchantInfo(); if (tr) h += `<p class="muted">Tranchant : ${tr.couleur.emoji} ${tr.couleur.nom} (${tr.reste}/${tr.total}, dégâts ×${tr.mult}). Il baisse à chaque coup : aiguise ton arme en combat (🪨) ou dors à l'auberge.</p>`;
    h += `<h3>Équipements dans l'inventaire</h3>`; let n = 0;
    for (const k of Object.keys(S.inv).sort()) { const { id } = decoder(k); if (O(id).type !== "equipement") continue; n++; const err = verifierEquip(id);
      h += ligne(`${nomObj(k)} ${etoiles(O(id).rarete)} ×${S.inv[k]}`, descObj(id) + (err ? `<br>❌ ${err}` : ""), `<button class="btn g" data-eq="${k}" ${err ? "disabled" : ""}>Équiper</button>`); }
    if (!n) h += `<p class="muted">Aucun. La forge fabrique armes et armures.</p>`;
  }
  if (onglet === "sac") {
    if (remplissageSac() || S.sacOr) h += `<h3>🎒 Sac d'expédition (${remplissageSac()}/${placesSac()})</h3><p class="muted">Rangé automatiquement en entrant dans un village. 🪙 ${S.sacOr || 0} or · ${Object.entries(S.sac).map(([k, n]) => `${O(k).emoji} ${O(k).nom} ×${n}`).join(", ") || "vide"}</p>`;
    const ids = Object.keys(S.inv).filter(k => S.inv[k] > 0 && O(decoder(k).id).type !== "equipement");
    if (!ids.length) h += `<p class="muted">Aucun objet.</p>`;
    const ordre = { consommable: 0, parchemin: 1, sac_mystere: 2, bourse: 2, cadeau: 2, outil: 3, secret: 4, materiau: 5 };
    for (const k of ids.sort((a, b) => (ordre[O(a).type] ?? 9) - (ordre[O(b).type] ?? 9) || O(a).nom.localeCompare(O(b).nom))) { const o = O(k), u = ["consommable", "parchemin", "sac_mystere", "bourse", "cadeau", "outil"].includes(o.type);
      h += ligne(`${o.emoji} ${o.nom} ${etoiles(o.rarete)} ×${S.inv[k]}`, descObj(k) + (o.vente ? ` · vente ${o.vente} 🪙` : ""), u ? `<button class="btn g" data-use="${k}">${o.type === "outil" ? "Voyager" : "Utiliser"}</button>` : ""); }
  }
  if (onglet === "craft") {
    h += `<p class="muted">Fabrication personnelle (partout, gratuite).</p>`;
    for (const [id, r] of Object.entries(D.recettes.personnel)) { if (r.event === "noel" && !noelActif()) continue; if (r.classes && !r.classes.includes(S.classe)) continue;
      const bl = S.niv < (r.niveau || 1); h += ligne(`${O(id).emoji} ${O(id).nom}`, `${descObj(id)}<br>${bl ? "🔒 Niveau " + r.niveau : recTxt(r.objets)}`, `<button class="btn g" data-cr="${id}" ${!bl && hasItems(r.objets) ? "" : "disabled"}>Fabriquer</button>`); }
  }
  if (onglet === "quetes") {
    const ids = Object.keys(S.quetes);
    if (!ids.length) h += `<p class="muted">Aucune quête en cours. Regarde les tableaux des quêtes 📜 des villages et parle aux habitants qui ont un ❗ ou une ⭐ (histoire).</p>`;
    for (const id of ids) { const q = D.quetes[id]; h += ligne(q.nom, `${D.villagesL[q.village]?.nom || ""}${q.pnj ? " · " + D.habitants[q.pnj]?.nom : ""}<br>${textEtape(id)}`, `<button class="btn r" data-x="${id}">✕</button>`); }
    const hist = Object.values(D.quetes).filter(q => q.histoire); const faites = hist.filter(q => S.quetesFaites[q.id]).length;
    h += `<h3>⭐ Histoire : ${faites}/${hist.length} chapitres</h3>`;
    const suiv = hist.find(q => !S.quetesFaites[q.id] && !S.quetes[q.id]); if (suiv) h += `<p class="muted">Prochain chapitre : ${suiv.nom} — ${D.habitants[suiv.pnj]?.nom} (${D.villagesL[suiv.village]?.nom}), niveau ${suiv.niveau}${suiv.requiert && !S.quetesFaites[suiv.requiert] ? " · après le chapitre précédent" : ""}.</p>`;
    if (noelActif()) { const K2 = D.config.noel.krampus; h += `<h3>🎄 Noël</h3><p class="muted">❄️ ${S.flocons} flocons · 🎁 ${S.cadeaux} cadeaux ouverts · Créatures de Noël vaincues : ${S.noelKills}${S.niv >= K2.niveau_min ? ` (Krampus : ${Math.min(K2.kills_requis, S.noelKills - (S.krampusDernier || 0))}/${K2.kills_requis})` : ` (Krampus : niveau ${K2.niveau_min} requis)`} · Grand Krampus : ${Math.min(S.bossMondial, D.config.noel.boss_mondial.hp / 10)}/${D.config.noel.boss_mondial.hp / 10} dégâts</p>`; }
    h += `<p class="muted">👑 Roi Slime : ${Math.min(30, (S.killsZone.coeur || 0) - (S.bossDernier || 0))}/${D.config.expedition.boss_kills_requis} monstres du Cœur de la Forêt vaincus pour le réveiller.</p>`;
    if (peutVoyager()) h += `<button class="btn g" data-o="voy" style="width:100%">🗺️ Voyager</button>`;
  }
  if (onglet === "best") {
    for (const id in D.mobs) { const M2 = D.mobs[id], n = S.tues[id] || 0; if (M2.noel && !noelActif() && !n) continue;
      const img = IMGS_MOBS.has(id) ? `<div class="mobimg" style="background-image:url(img/mob_${id}.jpg);${n ? "" : "filter:brightness(0)"}"></div>` : `<div class="mobimg emo">${n ? M2.emoji : "❔"}</div>`;
      h += `<div class="row">${img}<div class="t">${n ? M2.emoji + " " + M2.nom : "???"} <span class="muted">niv. ${M2.niveau}${M2.boss ? " · 👑 Boss" : ""}</span><small>${n ? `Vaincus : ${n} · ❤️ ${M2.hp} ⚔️ ${M2.atk} 🛡️ ${M2.def}${Object.entries(M2.modificateurs || {}).length ? " · " + Object.entries(M2.modificateurs).map(([k, v]) => `${k} ${v > 0 ? "+" : ""}${v} %`).join(", ") : ""}<br>Butin : ${(M2.loot || []).map(l => O(l.objet).emoji + " " + l.chance + " %").join(" ")}` : "Pas encore vaincu"}</small></div></div>`; }
  }
  if (onglet === "opt") {
    h += ligne("🎵 Musique", "Thèmes d'ambiance générés par le jeu", `<button class="btn ${PREFS.musique ? "g" : ""}" data-o="mus">${PREFS.musique ? "Activée" : "Coupée"}</button>`)
      + ligne("🔉 Volume de la musique", Math.round(PREFS.volMus * 100) + " %", `<button class="btn" data-o="vm-">−</button><button class="btn" data-o="vm+">+</button>`)
      + ligne("🔊 Bruitages", "", `<button class="btn ${PREFS.sons ? "g" : ""}" data-o="sfx">${PREFS.sons ? "Activés" : "Coupés"}</button>`)
      + ligne("🎬 Introduction", "Le début de l'histoire", `<button class="btn" data-o="intro">Revoir</button>`)
      + ligne("🎓 Didacticiel", S.tuto && !S.tuto.fini ? "En cours" : "Les bases du jeu, avec la flèche dorée", `<button class="btn" data-o="tuto">${S.tuto && !S.tuto.fini ? "Passer" : "Recommencer"}</button>`)
      + `<br><button class="btn g" data-o="save" style="width:100%">💾 Sauvegarder</button><br><br><button class="btn r" data-o="reset" style="width:100%">🗑️ Effacer la partie</button>
      <p class="muted">Joystick (glisser à gauche) ou flèches/ZQSD pour bouger. ⚔️ (Espace ou J) : frapper (appuie plusieurs fois pour un combo, puis pause), et parler près d'un habitant. Garde appuyé avec une arme lourde ou un arc pour charger. 🌀 (Maj ou K) : roulade. Compétences : boutons ronds (1 à 4). 🧪 (R) : utiliser l'objet, ⇄ (F) : changer d'objet. ☰ ou I : ce menu. ⏸, Échap ou P : pause (le bouton retour du téléphone aussi).<br><br>Version 2.0 : toutes les données (monstres, objets, quêtes, habitants, recettes) viennent du bot givbot. Ce qui n'existe qu'à plusieurs (classement, dons entre joueurs, groupes) n'est pas dans le jeu solo.</p>`;
  }
  ouvrirPanel("☰ Menu", h, tabs);
  bind("button[data-st]", d => { if (!S.pts) return; S.base[d.st]++; S.pts--; limiterVie(); sauver(true); ouvrirMenu("profil"); });
  bind("button[data-st5]", d => { if (S.pts < 5) return; S.base[d.st5] += 5; S.pts -= 5; limiterVie(); sauver(true); ouvrirMenu("profil"); });
  bind("button[data-cl]", d => { const c = D.classes[d.cl]; dire("🎓 " + c.nom, `${c.description}\n\nTu pourras en changer plus tard auprès de Maître Orion, au Sanctuaire de l'Éveil (Firstia). Devenir ${c.nom} ?`, [["Oui !", () => { fermerPanel(); choisirClasse(d.cl); }], ["Non", () => ouvrirMenu("profil")]]); });
  bind("button[data-ti]", d => { S.titre = d.ti; sauver(true); ouvrirMenu("profil"); });
  bind("button[data-de]", d => { desequiper(d.de); ouvrirMenu("equip"); });
  bind("button[data-eq]", d => { equiper(d.eq); ouvrirMenu("equip"); });
  bind("button[data-use]", d => { const o = O(decoder(d.use).id); if (o.type === "outil") { fermerPanel(); return ouvrirVoyage(); } utiliserObjet(d.use); if (!$("panel").classList.contains("hidden")) ouvrirMenu("sac"); });
  bind("button[data-cr]", d => { const r = D.recettes.personnel[d.cr]; if (!hasItems(r.objets)) return; takeItems(r.objets); addItem(d.cr); son("pick"); toast("⚗️ Fabriqué : " + O(d.cr).nom); sauver(true); ouvrirMenu("craft"); });
  bind("button[data-x]", d => dire("📜 Abandonner", `Abandonner « ${D.quetes[d.x].nom} » ?`, [["Oui", () => { delete S.quetes[d.x]; sauver(true); ouvrirMenu("quetes"); }], ["Non", () => ouvrirMenu("quetes")]]));
  bind("button[data-o]", d => {
    if (d.o === "voy") { fermerPanel(); return ouvrirVoyage(); }
    if (d.o === "intro") { fermerPanel(); return jouerIntro(); }
    if (d.o === "tuto") { fermerPanel(); if (S.tuto && !S.tuto.fini) return passerTuto(); S.tuto = { e: 1 }; tutoDist = 0; transition(() => { entrerCarte("firstia", 15.5, 12.6); majObjectif(true); }); return; }
    if (["mus", "sfx", "vm-", "vm+"].includes(d.o)) { if (d.o === "mus") PREFS.musique = !PREFS.musique; if (d.o === "sfx") PREFS.sons = !PREFS.sons; if (d.o === "vm-") PREFS.volMus = Math.max(.1, +(PREFS.volMus - .1).toFixed(1)); if (d.o === "vm+") PREFS.volMus = Math.min(1.5, +(PREFS.volMus + .1).toFixed(1)); sauverPrefs(); initAudio(); volumeMusique(); musique(PREFS.musique ? pisteVoulue() : null); return ouvrirMenu("opt"); }
    if (d.o === "save") sauver(); else dire("⚠️ Effacer", "Effacer définitivement ta partie ?", [["Oui, effacer", () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } location.reload(); }], ["Annuler", null]]);
  });
}
// ---------------------------------------------------------------- COMBAT EN TEMPS RÉEL (calculs du bot, action à la Monster Hunter)
const IMGS_MOBS = new Set(["slime", "vorpalin", "champignon", "serpent", "gobelin", "loup", "meute_loups", "arbre_vivant", "guepe", "roi_slime", "empereur_slime"]);
const reductionDef = v => Math.min(D.config.reduction_max, v * D.config.reduction_par_def) / 100;
const TOUR = 3; // 1 tour du bot = 3 secondes ici
const BOSS_HP = 3; // les boss ont 3 fois plus de HP qu'au tour par tour (combats plus longs, comme dans Monster Hunter)
function creerMob(id, rare) {
  const b = D.mobs[id], r = rare && b.rare ? b.rare : {};
  const m = { id, nom: r.nom || b.nom, emoji: r.emoji || b.emoji || "👾", rare: !!(rare && b.rare) || !!b.est_rare, boss: !!b.boss, noel: !!b.noel, niveau: b.niveau,
    hpMax: r.hp || b.hp, atk: r.atk || b.atk, def: b.def || 0, res: b.res || 0, vitesse: b.vitesse || 2, modificateurs: b.modificateurs || {}, immunites: b.immunites || [],
    attaque: b.attaque || { nom: "Attaque" }, competences: JSON.parse(JSON.stringify(r.competences || b.competences || [])), xp: r.xp || b.xp, or: r.or || b.or, loot: r.loot || b.loot || [],
    groupe: r.groupe || b.groupe || null, chef: b.chef || null, description: r.description || b.description };
  if (m.boss) m.hpMax *= BOSS_HP;
  for (const c of m.competences) { c.cdT = 0; c.utilise = false; c.seuils_faits = []; c.tT = (c.tous_les || 0) * TOUR; }
  return m;
}
// Styles d'armes : portée (cases), angle du coup (radians), combo (multiplicateurs), durée d'un coup, temps de récupération
// Styles d'armes. coups = le combo (un appui = un coup) ; delai = attente entre deux coups ; fin = pause après le dernier coup du combo
// m = multiplicateur de dégâts ; zone = coup tout autour ; hits = touches multiples ; multi = plusieurs projectiles ; perce = traverse ; explosion = rayon
const STYLES = {
  aucun: { portee: 1.2, angle: 1.9, duree: .34, delai: .2, fin: .7, coups: [{ nom: "Coup", m: 1 }, { nom: "Gros coup", m: 1.5, secousse: .12 }] },
  epee_bouclier: { portee: 1.3, angle: 2, duree: .26, delai: .14, fin: .6, bouclier: true, coups: [{ nom: "Taille", m: .9 }, { nom: "Revers", m: .95 }, { nom: "Coup de bouclier", m: 1.35, etourdir: 25, recul: 2.5 }] },
  grande_epee: { portee: 1.8, angle: 2.6, duree: .5, delai: .32, fin: 1.1, charge: true, lourd: true, coups: [{ nom: "Frappe", m: 1.3 }, { nom: "Balayage", m: 1.4, angle: 3.6 }, { nom: "Coup vertical", m: 2.1, angle: 1.4, portee: 2.1, secousse: .3, duree: 1.2 }] },
  marteau: { portee: 1.45, angle: 2.3, duree: .44, delai: .3, fin: 1, charge: true, lourd: true, coups: [{ nom: "Coup", m: 1.2 }, { nom: "Coup montant", m: 1.35, choc: 1 }, { nom: "Fracas", m: 1.9, zone: 2, choc: 2, secousse: .35, duree: 1.2 }] },
  doubles_lames: { portee: 1.1, angle: 1.8, duree: .16, delai: .06, fin: .75, coups: [{ nom: "Entaille", m: .5 }, { nom: "Entaille", m: .5 }, { nom: "Double entaille", m: .6, hits: 2 }, { nom: "Tourbillon", m: .45, zone: 1.6, hits: 3, duree: 1.6 }] },
  dague: { portee: 1.05, angle: 1.6, duree: .19, delai: .08, fin: .6, dos: true, coups: [{ nom: "Estoc", m: .7 }, { nom: "Estoc", m: .75 }, { nom: "Coup bas", m: 1.2, saigne: true, crit: 25 }] },
  masse: { portee: 1.3, angle: 2, duree: .32, delai: .2, fin: .75, coups: [{ nom: "Coup", m: 1 }, { nom: "Revers", m: 1.1 }, { nom: "Jugement", m: 1.45, zone: 1.5, soin: 3, secousse: .15 }] },
  arc: { tir: "fleche", vitesse: 15, portee: 8, duree: .32, delai: .28, fin: .9, charge: true, coups: [{ nom: "Tir", m: .9 }, { nom: "Tir", m: .9 }, { nom: "Tir triple", m: .8, multi: 3 }] },
  arbalete: { tir: "carreau", vitesse: 19, portee: 9, duree: .5, delai: .5, fin: 1.1, coups: [{ nom: "Carreau", m: 1.3 }, { nom: "Carreau", m: 1.3 }, { nom: "Carreau perçant", m: 1.8, perce: true }] },
  baton: { tir: "orbe", vitesse: 9, portee: 7, duree: .38, delai: .26, fin: .9, magique: true, coups: [{ nom: "Orbe", m: 1 }, { nom: "Orbe", m: 1 }, { nom: "Nova", m: 1.6, explosion: 1.4 }] },
  orbe: { tir: "orbe", vitesse: 11, portee: 7, duree: .28, delai: .16, fin: .8, magique: true, coups: [{ nom: "Éclat", m: .75 }, { nom: "Éclat", m: .75 }, { nom: "Éclat", m: .8 }, { nom: "Rafale", m: .6, multi: 3 }] },
};
const fmtS = v => String(+v.toFixed(2)).replace(".", ",");
// Façon d'attaquer de chaque monstre
const PAT = {
  slime: { k: "saut", portee: 2.4, rayon: .9, prep: .6, act: .45, recup: .8, cd: [1.4, 2.2], vit: 1.3 },
  vorpalin: { k: "ruee", portee: 2.8, prep: .42, act: .28, recup: .6, cd: [1, 1.8], vit: 2.6 },
  champignon: { k: "zone", rayon: 1.5, prep: .8, recup: .9, cd: [1.8, 2.6], vit: 1 },
  serpent: { k: "ruee", portee: 2.2, prep: .45, act: .22, recup: .7, cd: [1.2, 2], vit: 2 },
  gobelin: { k: "coup", portee: 1.4, angle: 1.9, prep: .45, recup: .6, cd: [1, 1.7], vit: 2.2 },
  loup: { k: "ruee", portee: 3.4, prep: .42, act: .3, recup: .65, cd: [1, 1.8], vit: 3 },
  meute_loups: { k: "ruee", portee: 3.4, prep: .42, act: .3, recup: .65, cd: [1, 1.8], vit: 3 },
  arbre_vivant: { k: "zone", rayon: 2.1, prep: 1, recup: 1.1, cd: [2, 3], vit: 1.1 },
  guepe: { k: "ruee", portee: 3, prep: .36, act: .25, recup: .55, cd: [.9, 1.5], vit: 3.2, vole: true },
  roi_slime: { k: "saut", portee: 6, rayon: 2.4, prep: 1, act: .7, recup: 1.1, cd: [1.6, 2.6], vit: 1.4 },
  empereur_slime: { k: "saut", portee: 7, rayon: 2.6, prep: .85, act: .6, recup: 1, cd: [1.4, 2.2], vit: 1.6 },
  bonhomme_neige: { k: "tir", portee: 6, prep: .7, recup: .7, cd: [1.6, 2.4], vit: 1.2, distance: 3.5 },
  lutin_voleur: { k: "ruee", portee: 2.4, prep: .36, act: .22, recup: .5, cd: [.9, 1.4], vit: 3.2 },
  renne_enrage: { k: "ruee", portee: 5, prep: .6, act: .45, recup: .9, cd: [1.6, 2.4], vit: 2.6 },
  golem_glace: { k: "zone", rayon: 2.3, prep: 1, recup: 1.2, cd: [2, 3], vit: 1 },
  krampus: { k: "mix", portee: 2.4, angle: 2.6, rayon: 2.6, prep: .75, act: .4, recup: .9, cd: [1.3, 2], vit: 2.2 },
  krampus_dore: { k: "mix", portee: 2.6, angle: 2.8, rayon: 2.8, prep: .65, act: .35, recup: .8, cd: [1.1, 1.8], vit: 2.5 },
};
const LOOK_GARDE = t => t === "meute_loups" ? "loup" : /slime/.test(t) ? "slime" : /krampus/.test(t) ? "lutin_voleur" : t;
let projs = [], textes = [], hitStop = 0, secousse = 0, ralenti = 0, SCc = null, SCt = 0;
function sc() { if (!SCc || SCt <= 0) { SCc = st(); SCt = .25; } return SCc; }
const styleArme = () => STYLES[sc().armeType] || STYLES.aucun;
Object.assign(P, { ang: Math.PI / 2, etat: "libre", et: 0, ed: 0, combo: 0, comboT: 0, buf: 0, endu: 100, enduT: 0, charge: 0, btn: false, btnT: 0, kx: 0, ky: 0, frappe: false, recharges: {}, poison: null, regen: null, buff: null, antidote: 0, mpPart: 0, chargeBonus: 0, objSel: 0, rx: 0, ry: 0, effet: null });
const radMob = m => (m.boss ? .9 : m.type === "arbre_vivant" || m.type === "golem_glace" || m.type === "meute_loups" ? .5 : .38) * (m.garde ? .85 : 1);
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
const dirDeAng = a => { const c = Math.cos(a), s = Math.sin(a); return Math.abs(c) > Math.abs(s) ? (c < 0 ? 1 : 2) : (s < 0 ? 3 : 0); };
function texte(x, y, t, col = "#fff", gros = false) { textes.push({ x: x + rnd(-.2, .2), y, t, col, gros, vie: gros ? 1.1 : .8, a: 0 }); }
function secouer(f) { secousse = Math.max(secousse, f); }
function enCombatAction() { return mobs.some(m => m.aggro && m.hp > 0 && Math.hypot(m.x - P.x, m.y - P.y) < 11); }

// ----- Monstres : initialisation (stats du bot)
function initMob(m) {
  if (m.garde) { const g = m.garde; m.s = { id: m.type, nom: g.nom, emoji: "👾", hpMax: g.hp, atk: g.atk, def: Math.floor((g.def || 0)), res: 0, vitesse: 2, modificateurs: {}, immunites: [], attaque: { nom: "Attaque" }, competences: [], xp: 0, or: [0, 0], loot: [], niveau: g.niveau || 1 }; }
  else m.s = creerMob(m.type, m.rare);
  m.hp = m.s.hpMax; m.etat = "erre"; m.et = 0; m.cd = rnd(.6, 1.4); m.aggro = false; m.stun = 0; m.flash = 0; m.kx = m.ky = 0; m.choc = 0; m.st = {}; m.buff = null; m.malus = null; m.rage = false; m.ang = 0; m.r = radMob(m);
  m.pat = PAT[m.garde ? LOOK_GARDE(m.chefType) : m.type] || PAT.gobelin;
  if (m.s.groupe && !m.garde) { const g = m.s.groupe, n = rint(g.min || 1, g.max || g.min || 1); for (let i = 0; i < n; i++) ajouterGarde(m, { nom: g.nom, hp: g.hp, atk: g.atk, def: Math.floor(m.s.def / 2), niveau: m.s.niveau }); }
}
function ajouterGarde(chef, g, pres) {
  let x = chef.x + rnd(-1.2, 1.2), y = chef.y + rnd(-1.2, 1.2);
  if (solide(map, Math.floor(x), Math.floor(y))) { x = chef.x; y = chef.y; }
  const t = LOOK_GARDE(chef.type), m = { type: t, chefType: chef.type, garde: g, chef, x, y, ox: chef.ox, oy: chef.oy, vx: 0, vy: 0, t: 0, anim: rnd(0, 6), face: 1, alerte: 0, apparition: pres ? .6 : 0 };
  initMob(m); m.pat = PAT[t] || PAT.gobelin; if (chef.aggro) m.aggro = true; mobs.push(m); return m;
}
function provoquer(m) {
  if (!m.aggro) { m.aggro = true; m.alerte = .8; if (m.etat === "erre") { m.etat = "poursuit"; m.cd = Math.min(m.cd, .6); } }
  for (const o of mobs) if (o !== m && !o.aggro && (o.chef === m || m.chef === o || (m.chef && o.chef === m.chef))) { o.aggro = true; o.etat = "poursuit"; }
}

// ----- Joueur : attaques, roulade, objets
function attaquePresse() {
  if (!S || uiOuverte || transit || P.etat === "ko") return; initAudio();
  const c = cible(); if (c && !enCombatAction()) { interagir(); return; }
  if (P.btn) return; P.btn = true; P.btnT = 0;
  if (P.finCd && P.cdT > .15) { P.buf = 0; const ab = $("abtn"); ab.classList.remove("refus"); void ab.offsetWidth; ab.classList.add("refus"); return; }
  P.buf = styleArme().charge && P.etat === "libre" && P.cdT <= 0 ? 0 : .35;
}
function attaqueRelache() {
  if (!P.btn) return; P.btn = false;
  if (P.etat === "charge") { const niv = P.charge >= 1.1 ? 2 : P.charge >= .55 ? 1 : 0; lancerAttaque(niv); }
  else if (styleArme().charge && P.btnT <= .22 && !(P.finCd && P.cdT > .15)) P.buf = .35;
}
function cibleAuto(portee) {
  let best = null, bs = 1e9;
  for (const m of mobs) { if (m.hp <= 0 || m.apparition > 0) continue; const d = Math.hypot(m.x - P.x, m.y - P.y) - m.r; if (d > portee) continue; const a = Math.atan2(m.y - P.y, m.x - P.x), sc2 = d + angDiff(a, P.ang) * 1.2 - (m.aggro ? .5 : 0); if (sc2 < bs) { bs = sc2; best = m; } }
  return best;
}
function viser(portee) { const m = cibleAuto(portee); if (m) { P.ang = Math.atan2(m.y - P.y, m.x - P.x); P.dir = dirDeAng(P.ang); } return m; }
function lancerAttaque(niveauCharge = -1) {
  const stl = styleArme(), n = stl.coups.length, i = niveauCharge >= 0 ? n - 1 : P.comboT > 0 ? Math.min(P.combo, n - 1) : 0, c = stl.coups[i];
  P.coup = c; P.coupI = i; P.etat = "attaque"; P.et = 0; P.ed = stl.duree * (c.duree || 1) * (niveauCharge >= 0 ? 1.15 : 1); P.frappe = false; P.buf = 0; P.charge = 0;
  P.mult = c.m * (niveauCharge >= 0 ? [1.2, 1.7, 2.4][niveauCharge] : 1); P.niveauCharge = niveauCharge; P.finCombo = i === n - 1 || niveauCharge >= 0;
  viser(stl.tir ? stl.portee : (c.zone || c.portee || stl.portee) + 1.6);
  if (!stl.tir) son("swing");
  if (niveauCharge >= 0) texte(P.x, P.y - 1.6, ["Coup chargé", "Coup chargé ★", "Coup chargé ★★"][niveauCharge], "#ffd76a", true);
  else if (n > 1 && i > 0) texte(P.x, P.y - 1.6, P.finCombo ? `★ ${c.nom} !` : c.nom, P.finCombo ? "#ffd76a" : "#e8f0ff", P.finCombo);
}
function frappeJoueur() {
  const stl = styleArme(), s = sc(), c = P.coup || {};
  if (stl.tir) {
    const fl = s.passif.fleches && S.fleches ? S.fleches.type : null, mag = !!stl.magique || s.attaqueMagique;
    const multi = c.multi || (P.niveauCharge >= 1 && stl.tir === "fleche" ? 3 : 1);
    for (let k = 0; k < multi; k++) { const centre = k === (multi - 1) / 2 || multi === 1, da = multi > 1 ? (k - (multi - 1) / 2) * .16 : 0;
      tirer({ de: "p", k: stl.tir, x: P.x + Math.cos(P.ang) * .4, y: P.y - .35 + Math.sin(P.ang) * .4, ang: P.ang + da, v: stl.vitesse, portee: stl.portee, mult: P.mult * (centre ? 1 : .7), o: { magique: mag, fleche: centre && !!fl, perce: !!c.perce || P.niveauCharge >= 2, explosion: c.explosion || 0 }, col: c.explosion ? "#e0a0ff" : undefined }); }
    son(mag ? "magie" : "tir"); return;
  }
  const portee = c.zone || c.portee || stl.portee, angle = c.angle || stl.angle; let touche = false;
  for (const m of [...mobs]) {
    if (m.hp <= 0 || m.apparition > 0) continue; const dx = m.x - P.x, dy = m.y - (P.y - .1), d = Math.hypot(dx, dy);
    if (d - m.r > portee || (!c.zone && d > .5 && angDiff(Math.atan2(dy, dx), P.ang) > angle / 2 + .25)) continue;
    const o = { critBonus: c.crit || 0, choc: c.choc || 0 }; if (stl.dos && m.etat !== "poursuit" && angDiff(Math.atan2(-dy, -dx), m.ang) < 1.2) o.critBonus += 30;
    touche = true; frapperMob(m, P.mult, o);
    for (let k = 1; k < (c.hits || 1); k++) setTimeout(() => { if (m.hp > 0 && m.mort === undefined) frapperMob(m, P.mult, { choc: 0 }); }, k * 75);
    if (m.hp > 0) {
      if (c.etourdir && chance(c.etourdir)) etourdirMob(m, 1.4);
      if (c.recul && !m.s.boss) { const a = Math.atan2(dy, dx); m.kx += Math.cos(a) * c.recul * 2; m.ky += Math.sin(a) * c.recul * 2; }
      if (c.saigne) etatMob(m, "saignement", Math.max(2, Math.round(s.atk * .25)), 3);
    }
  }
  if (c.soin && touche) { const av = S.hp; S.hp = Math.min(s.hpMax, S.hp + Math.max(1, Math.round(s.hpMax * c.soin / 100))); if (S.hp > av) texte(P.x, P.y - 1.2, "+" + (S.hp - av), "#8fe39a"); }
  if (c.zone) onde(P.x, P.y, c.zone, P.finCombo ? "#ffd76a" : "#ffffffaa");
  if (c.secousse && touche) secouer(c.secousse);
  for (let i = 0; i < 6; i++) { const a = c.zone ? rnd(0, 6.28) : P.ang + rnd(-angle / 2, angle / 2); emettre("poussiere", P.x + Math.cos(a) * portee * .8, P.y + Math.sin(a) * portee * .8, { vie: .3 }); }
  if (stl.lourd && (P.niveauCharge >= 1 || P.finCombo)) { secouer(.25); son("boum"); }
}
function roulade() {
  if (!S || uiOuverte || transit) return; initAudio();
  if (P.etat === "ko" || P.etat === "roulade" || (P.etat === "touche" && P.et < .15)) return;
  if (P.endu < 25) { texte(P.x, P.y - 1.2, "Fatigué…", "#ffd76a"); return; }
  avancerTuto("rouler"); P.tutoAlerte = false;
  P.endu -= 25; P.enduT = .6; P.etat = "roulade"; P.et = 0; P.ed = .36; P.charge = 0; P.combo = 0; P.comboT = 0; P.buf = 0;
  let ix = input.x, iy = input.y; if (keys.ArrowLeft || keys.KeyA || keys.KeyQ) ix = -1; if (keys.ArrowRight || keys.KeyD) ix = 1; if (keys.ArrowUp || keys.KeyW || keys.KeyZ) iy = -1; if (keys.ArrowDown || keys.KeyS) iy = 1;
  const a = Math.hypot(ix, iy) > .2 ? Math.atan2(iy, ix) : P.ang; P.rx = Math.cos(a); P.ry = Math.sin(a); P.ang = a; P.dir = dirDeAng(a); son("roulade");
  for (let i = 0; i < 5; i++) emettre("poussiere", P.x + rnd(-.2, .2), P.y + .3, { vie: .5 });
}
// Barre d'objets rapides : consommables + aiguiser
function objetsRapides() { const l = Object.keys(S.inv).filter(k => S.inv[k] > 0 && O(k).type === "consommable" && O(k).effet && !O(k).effet.sac_bonus).sort((a, b) => (O(a).effet.soin_pct ? 0 : 1) - (O(b).effet.soin_pct ? 0 : 1)); if (tranchantInfo()) l.unshift("_aiguiser"); return l; }
function objetActuel() { const l = objetsRapides(); if (!l.length) return null; P.objSel = ((P.objSel % l.length) + l.length) % l.length; return l[P.objSel]; }
function changerObjet() { P.objSel++; majBoutons(true); son("pick"); }
function utiliserRapide() {
  if (!S || uiOuverte || transit || P.etat === "ko" || P.etat === "boit" || P.etat === "aiguise") return;
  const k = objetActuel(); if (!k) return toast("Aucun objet. Achète des potions au marché !");
  if (k === "_aiguiser") { if ((S.tranchantUse || 0) === 0) return texte(P.x, P.y - 1.3, "Déjà affûtée", "#cfe8ff"); P.etat = "aiguise"; P.et = 0; P.ed = 1.4; P.charge = 0; return; }
  const o = O(k), r = refusConso(o); if (r) return toast("❌ " + r);
  P.etat = "boit"; P.et = 0; P.ed = .75; P.objBu = k; P.charge = 0;
}
function finObjet() {
  if (P.etat === "aiguise") { S.tranchantUse = 0; const t = tranchantInfo(); texte(P.x, P.y - 1.4, `${t.couleur.emoji} Affûtée !`, "#cfe8ff"); son("pick"); for (let i = 0; i < 10; i++) emettre("etincelle", P.x + rnd(-.4, .4), P.y - .5, { vy: -rnd(.5, 1.5), vx: rnd(-1, 1), vie: .6 }); return; }
  const k = P.objBu, o = O(k); if (!qte(k)) return; takeItems({ [k]: 1 }); avancerTuto("potion");
  const r = appliquerConso(o, null);
  if (o.effet?.antidote) { P.poison = null; P.antidote = 30; } if (o.effet?.buff_atk) P.buff = { pct: o.effet.buff_atk, t: (o.effet.duree || 3) * TOUR };
  texte(P.x, P.y - 1.4, `${o.emoji} ${r}`, "#8fe39a"); son("soin"); for (let i = 0; i < 8; i++) emettre("eclat", P.x + rnd(-.5, .5), P.y - rnd(0, 1.2), { vy: -rnd(.5, 1), vie: .8, c: o.effet?.mana_pct && !o.effet?.soin_pct ? "#8ac8ff" : "#8fe39a" });
  majHUD(); majBoutons(true);
}
// Compétences de l'arme et sorts du grimoire
const recharge = c => 2 + (c.recharge || 0) * 2.5;
function competence(i) {
  if (!S || uiOuverte || transit || P.etat === "ko") return; initAudio();
  const c = actionsSpeciales()[i]; if (!c) return;
  if ((P.recharges[c.id] || 0) > 0) return; if (S.mp < c.mp) { texte(P.x, P.y - 1.3, "Pas assez de MP", "#8ac8ff"); return; }
  if (["attaque", "roulade", "touche", "boit", "aiguise"].includes(P.etat) && !(P.etat === "attaque" && P.et > P.ed * .6)) { P.bufComp = i; return; }
  S.mp -= c.mp; P.recharges[c.id] = recharge(c); const e = c.effet || {}, s = sc();
  bannierePerso(c.nom); son("magie");
  if (e.charge) { P.chargeBonus = e.charge; texte(P.x, P.y - 1.4, `⚡ Prochain coup ×${e.charge}`, "#ffd76a"); }
  if (e.soin_pct) { const av = S.hp; S.hp = Math.min(s.hpMax, S.hp + Math.round(s.hpMax * e.soin_pct / 100 * (1 + s.soinsBonus / 100))); texte(P.x, P.y - 1.4, `+${S.hp - av} HP`, "#8fe39a", true); for (let k = 0; k < 10; k++) emettre("eclat", P.x + rnd(-.6, .6), P.y - rnd(0, 1.3), { vy: -rnd(.5, 1.2), vie: .9, c: "#8fe39a" }); }
  if (e.regen) P.regen = { hp: Math.round(e.regen * (1 + s.soinsBonus / 100)), t: (e.duree_regen || 3) * TOUR, tick: 1.5 };
  if (e.buff_atk) { P.buff = { pct: e.buff_atk, t: (e.duree || 3) * TOUR }; texte(P.x, P.y - 1.4, `⚔️ +${e.buff_atk} % ATK`, "#ffd76a"); }
  if (e.degats) {
    const stl = styleArme(), mag = e.type === "magie", col = e.element ? { eau: "#5ab8ff", feu: "#ff7a2a", foret: "#6ad86a", air: "#cfefff", glace: "#a8f0ff" }[e.element] : mag ? "#c8a8ff" : "#fff6c0";
    const o = { magique: mag, element: e.element, critGaranti: !!e.crit_garanti, critBonus: e.crit_bonus || 0, ignoreDef: e.ignore_def || 0, choc: e.choc || 0, comp: e, col };
    P.etat = "competence"; P.et = 0; P.ed = .38; P.effet = { col, toutes: !!e.toutes_cibles, t: 0 };
    if (e.toutes_cibles) { const R = 2.5; setTimeout(() => { for (const m of [...mobs]) if (m.hp > 0 && Math.hypot(m.x - P.x, m.y - P.y) - m.r < R) frapperMob(m, e.degats, o); onde(P.x, P.y, R, col); secouer(.3); son("boum"); }, 120); }
    else if (stl.tir || mag) { viser(8); for (let k = 0; k < (e.coups || 1); k++) setTimeout(() => tirer({ de: "p", k: mag ? "sort" : stl.tir, col, x: P.x, y: P.y - .35, ang: P.ang + (e.coups > 1 ? (k - (e.coups - 1) / 2) * .12 : 0), v: (stl.vitesse || 11) * 1.1, portee: 8, mult: e.degats, o: { ...o, perce: true } }), k * 110); }
    else { viser(stl.portee + 1.8); for (let k = 0; k < (e.coups || 1); k++) setTimeout(() => { for (const m of [...mobs]) { if (m.hp <= 0) continue; const dx = m.x - P.x, dy = m.y - P.y, d = Math.hypot(dx, dy); if (d - m.r <= stl.portee + .5 && (d < .5 || angDiff(Math.atan2(dy, dx), P.ang) < (stl.angle + .6) / 2 + .25)) frapperMob(m, e.degats, o); } son("swing"); }, 90 + k * 130); }
  }
  majHUD(); majBoutons(true);
}
function bannierePerso(t) { const b = $("banniere"); b.textContent = t; b.className = "joueur"; void b.offsetWidth; b.className = "joueur on"; }
function banniereMob(t) { const b = $("banniere"); b.textContent = t; b.className = "mob"; void b.offsetWidth; b.className = "mob on"; }
function onde(x, y, r, col) { textes.push({ onde: true, x, y, r, col, vie: .45, a: 0 }); }
function tirer(p) { projs.push({ ...p, vx: Math.cos(p.ang) * p.v, vy: Math.sin(p.ang) * p.v, dist: 0, deja: new Set(), r: p.k === "neige" ? .25 : p.k === "orbe" || p.k === "sort" ? .28 : .18 }); }

// ----- Dégâts sur un monstre (mêmes formules que le bot)
function frapperMob(m, mult, o = {}) {
  if (m.hp <= 0) return 0; const s = sc();
  const mag = o.magique || (!o.comp && s.attaqueMagique && styleArme().magique);
  let base = (mag ? s.matk : s.atk) * mult;
  if (P.buff) base *= 1 + P.buff.pct / 100;
  if (!mag && P.chargeBonus) { base *= P.chargeBonus; texte(m.x, m.y - 1.6, `⚡×${P.chargeBonus}`, "#ffd76a"); P.chargeBonus = 0; }
  const tr = !mag && !styleArme().tir ? tranchantInfo() : null;
  if (tr) { base *= tr.mult; S.tranchantUse = (S.tranchantUse || 0) + 1; const ap = tranchantInfo(); if (ap.couleur.id !== tr.couleur.id) texte(P.x, P.y - 1.5, `${ap.couleur.emoji} Tranchant ${ap.couleur.nom}`, "#ffb36a"); }
  const crit = o.critGaranti || chance(s.crit + (o.critBonus || 0)); if (crit) base *= s.passif.crit_mult || D.config.crit_mult;
  const fl = o.fleche && S.fleches ? S.fleches : null; let element = o.element || null;
  if (fl) { if (fl.type === "feu") element = "feu"; if (fl.type === "normale") base *= 1 + (fl.bonus || 0) / 100; if (--fl.nombre <= 0) { S.fleches = null; texte(P.x, P.y - 1.5, "Plus de flèches spéciales", "#ccc"); } }
  const type = mag ? "magie" : s.typeDegats;
  let def = mag ? m.s.res : Math.max(0, m.s.def - (m.malusDef || 0)); const ig = (o.ignoreDef || 0) + (s.passif.ignore_def || 0); if (ig) def = Math.floor(def * (1 - Math.min(100, ig) / 100));
  let d = base * (1 - reductionDef(def)); const mod = (m.s.modificateurs[type] || 0) + (mag && type !== "magie" ? (m.s.modificateurs.magie || 0) : 0) + (element ? (m.s.modificateurs[element] || 0) : 0); d = Math.max(1, Math.round(d * (1 + mod / 100)));
  if (s.trancheDestin && !m.s.boss && chance(s.trancheDestin)) { d = m.hp; texte(m.x, m.y - 1.8, "🔱 TRANCHE-DESTIN !", "#ffd76a", true); }
  m.hp -= d; m.flash = .12; provoquer(m); if (m.tuto) { avancerTuto("frapper"); if (etapeTuto() === "rouler") m.cd = .4; }
  const a = Math.atan2(m.y - P.y, m.x - P.x), kb = m.s.boss ? .2 : styleArme().lourd ? 3.2 : 1.6; m.kx += Math.cos(a) * kb; m.ky += Math.sin(a) * kb;
  if (crit) secouer(.18);
  texte(m.x, m.y - (m.boss ? 2.2 : 1.1), (crit ? "💥" : "") + d, crit ? "#ffd76a" : mod > 0 ? "#ff9a6a" : mod < 0 ? "#aaa" : "#fff", crit);
  son(crit ? "crit" : "hit");
  for (let i = 0; i < (crit ? 10 : 5); i++) emettre("eclat", m.x + rnd(-.3, .3), m.y - .4 + rnd(-.3, .3), { vx: Math.cos(a) * rnd(1, 3) + rnd(-1, 1), vy: Math.sin(a) * rnd(1, 3) - rnd(0, 1.5), vie: .35, c: o.col || (crit ? "#ffd76a" : "#fff") });
  P.mpPart += .35; if (P.mpPart >= 1) { P.mpPart -= 1; S.mp = Math.min(s.mpMax, S.mp + 1); }
  if (s.passif.vol_vie && !o.comp) { const h = Math.max(1, Math.round(d * s.passif.vol_vie / 100)); S.hp = Math.min(s.hpMax, S.hp + h); }
  if (o.comp?.vol_vie) { const h = Math.max(1, Math.round(d * o.comp.vol_vie / 100)); S.hp = Math.min(s.hpMax, S.hp + h); texte(P.x, P.y - 1.3, "+" + h, "#8fe39a"); }
  if (m.hp > 0) {
    const e = o.comp || {};
    if (e.poison) etatMob(m, "poison", e.poison, e.duree); else if (s.poisonArme && chance(s.poisonArme.chance)) etatMob(m, "poison", s.poisonArme.degats, s.poisonArme.duree); else if (S.huile && chance(S.huile.chance)) etatMob(m, "poison", S.huile.poison, S.huile.duree);
    if (e.saignement && chance(e.saignement_chance ?? 100)) etatMob(m, "saignement", e.saignement, e.duree); else if (s.saignementArme && chance(s.saignementArme.chance)) etatMob(m, "saignement", s.saignementArme.degats, s.saignementArme.duree);
    if (e.brulure) etatMob(m, "brulure", e.brulure, e.duree);
    if (fl?.type === "poison") etatMob(m, "poison", fl.poison, fl.duree); if (fl?.type === "feu") etatMob(m, "brulure", fl.brulure, fl.duree); if (fl?.type === "glace" && chance(fl.gel || 0)) etourdirMob(m, 1.5);
    if (e.etourdir && chance(e.etourdir)) etourdirMob(m, 2);
    if (e.malus_atk_mob) { m.malus = { pct: e.malus_atk_mob, t: (e.duree_malus || 2) * TOUR }; texte(m.x, m.y - 1.6, `⬇️ ATK -${e.malus_atk_mob} %`, "#9fd"); }
    const ch = s.passif.choc; if (ch && !mag) { m.choc += 1 + (o.choc || 0); if (m.choc >= (m.s.boss ? ch.seuil_boss : ch.seuil)) { m.choc = 0; texte(m.x, m.y - 2, "🔨 BOUM !", "#ffd76a", true); secouer(.35); etourdirMob(m, m.s.boss ? 2.2 : 2.8, true); } }
    if (m.etat === "prep" && !m.s.boss && (styleArme().lourd || crit) && chance(35)) { m.etat = "recup"; m.et = .5; texte(m.x, m.y - 1.6, "Interrompu !", "#9fe"); }
    verifierCompetencesMob(m);
  } else tuerMob(m);
  return d;
}
function etatMob(m, k, deg, duree) {
  if (k === "poison" && m.s.immunites.includes("poison")) { texte(m.x, m.y - 1.5, "Immunisé", "#aaa"); return; }
  if (!m.st[k]) texte(m.x, m.y - 1.5, { poison: "☠️ Empoisonné", saignement: "🩸 Saigne", brulure: "🔥 Brûle" }[k], "#bfa");
  m.st[k] = { deg, t: (duree || 3) * 1.5, tick: 1.5 };
}
function etourdirMob(m, t, force) {
  if (!force && (m.s.boss || m.s.immunites.includes("etourdissement"))) { texte(m.x, m.y - 1.5, "Résiste", "#aaa"); return; }
  m.stun = t; m.etat = "poursuit"; texte(m.x, m.y - 1.7, "💫 Étourdi", "#ffe"); }
function tuerMob(m) {
  m.hp = 0; m.mort = .5; m.etat = "mort";
  if (m.tuto && S.tuto && !S.tuto.fini) { const e = etapeTuto(); if (e === "frapper" || e === "rouler") S.tuto.e = TUTO.findIndex(t => t.id === "achever"); avancerTuto("achever"); }
  for (let i = 0; i < (m.s.boss ? 40 : 14); i++) emettre("eclat", m.x + rnd(-.5, .5), m.y - .4 + rnd(-.5, .3), { vx: rnd(-2, 2), vy: -rnd(.5, 2.5), vie: rnd(.4, .8), c: m.s.boss ? "#ffd76a" : "#fff" });
  if (m.garde) { son("hit"); return; }
  if (m.s.boss) { secouer(.6); ralenti = 1.2; }
  recompenses(m);
}
// Récompenses d'un monstre vaincu (comme dans le bot)
function recompenses(mob) {
  const m = mob.s, txt = [];
  let xp = m.xp * multEcartXp(S.niv, m.niveau) * bonusEvent("xp"); const premier = m.boss && !S.bossVaincus[m.id]; if (premier) xp *= D.config.premier_kill_boss_mult; xp = Math.floor(xp);
  let or = rint(m.or[0], m.or[1]); const cl = S.classe && D.classes[S.classe]; if (cl?.or_pct) or *= 1 + cl.or_pct / 100; or = Math.round(or * bonusEvent("or"));
  const dehors = !villageIci(); if (dehors) S.sacOr = (S.sacOr || 0) + or; else S.or += or;
  texte(mob.x, mob.y - 1.4, `+${xp} XP`, "#ffe68a"); if (or) texte(mob.x + .4, mob.y - .9, `+${or} 🪙`, "#ffd76a");
  const loot = tirerLoot(m.loot, bonusEvent("loot")), lt = [];
  for (const [k, n] of Object.entries(loot)) { let g = n; if (O(k).secret) addItem(k, n); else g = ramasser(k, n); if (g) lt.push(`${O(k).emoji} ${O(k).nom} ×${g}`); }
  if (lt.length) txt.push("🎒 " + lt.join(", "));
  S.tues[m.id] = (S.tues[m.id] || 0) + 1; if (map.region) S.killsZone[map.region] = (S.killsZone[map.region] || 0) + 1; if (m.rare) S.killsRares = (S.killsRares || 0) + 1; S.stats.combats++;
  if (S.huile && --S.huile.combats <= 0) { S.huile = null; txt.push("☠️ Ton huile empoisonnée est épuisée."); }
  if (m.boss) { S.bossVaincus[m.id] = (S.bossVaincus[m.id] || 0) + 1; if (m.id === "roi_slime" || m.id === "empereur_slime") S.bossDernier = S.killsZone.coeur || 0; txt.unshift(`👑 ${m.nom} est vaincu !${premier ? " (premier : XP ×2)" : ""}`); if (PREFS.musique) fanfare("victoire"); else son("win"); }
  if (noelActif()) {
    const F = D.config.noel.flocons; const fl = m.boss ? F.boss : Math.floor(1 + m.niveau / 10) * (m.noel ? F.mult_noel : 1) * (m.rare ? F.mult_rare : 1);
    S.flocons += fl; texte(mob.x - .4, mob.y - .5, `+${fl} ❄️`, "#cfefff"); if (m.noel) S.noelKills = (S.noelKills || 0) + 1;
    if (m.id === "krampus" || m.id === "krampus_dore") { S.krampusDernier = S.noelKills; ajouterTitre(D.config.noel.krampus.titre); txt.push(`🏅 Titre : « ${D.config.noel.krampus.titre} »`); }
    S.bossMondial = (S.bossMondial || 0) + m.hpMax; verifierBossMondial();
    if (!m.boss && chance(D.config.noel.cadeau.chance) && ramasser("cadeau_perdu", 1)) txt.push("🎁 Un cadeau perdu ! (il s'ouvrira au village)");
  }
  txt.push(...progresKill(m.id, m.rare, m.boss)); txt.push(...gainXP(xp));
  annoncer(txt); majHUD(); sauver(true);
}
let fileToasts = [], fileT = 0;
function annoncer(l) { fileToasts.push(...l.filter(Boolean)); }

// ----- Dégâts sur le joueur
function blesserJoueur(m, base, o = {}) {
  if (P.etat === "ko" || P.invuln > 0) return false;
  if (P.etat === "roulade" && P.et < .3) { if (!P.esqT) { texte(P.x, P.y - 1.4, "Esquivé !", "#cfefff"); P.esqT = .4; } return false; }
  const s = sc();
  if (chance(Math.min(20, s.esquive / 2))) { texte(P.x, P.y - 1.3, "💨 Esquive", "#cfefff"); return false; }
  const a = Math.atan2(m.y - P.y, m.x - P.x);
  if (s.blocage && P.etat !== "attaque" && angDiff(a, P.ang) < 1.4 && chance(s.blocage)) { texte(P.x, P.y - 1.3, "🛡️ Bloqué", "#ffe6a8"); P.kx -= Math.cos(a) * 2; P.ky -= Math.sin(a) * 2; son("hit"); P.invuln = .25; return false; }
  let mult = 1; if (m.buff) mult += m.buff.pct / 100; if (m.rage) mult += m.rage / 100; if (m.malus) mult *= 1 - m.malus.pct / 100;
  const d = Math.max(1, Math.round(base * mult * (1 - reductionDef(s.def))));
  S.hp -= d; P.invuln = .6; P.etat = "touche"; P.et = 0; P.ed = .28; P.charge = 0; P.combo = 0; P.comboT = 0; P.buf = 0; P.kx = -Math.cos(a) * (o.fort ? 7 : 4); P.ky = -Math.sin(a) * (o.fort ? 7 : 4);
  texte(P.x, P.y - 1.3, "-" + d, "#ff6b5b", o.fort); secouer(o.fort ? .45 : .22); son("hurt");
  const hf = $("hurtflash"); hf.classList.remove("on"); void hf.offsetWidth; hf.classList.add("on");
  if (o.poison) { if (P.antidote > 0) texte(P.x, P.y - 1.7, "💚 Antidote", "#8fe39a"); else { let dp = o.poison; if (s.resistPoison) dp = Math.max(1, Math.round(dp * (1 - s.resistPoison / 100))); P.poison = { deg: dp, t: (o.duree || 3) * 1.5, tick: 1.5 }; texte(P.x, P.y - 1.7, "☠️ Empoisonné", "#bfa"); } }
  if (o.vol) volSac(m, o.vol);
  if (S.hp <= 0) ko(m); majHUD(); return true;
}
function volSac(m, c) {
  if (!chance(c.chance)) return; const ks = Object.keys(S.sac).filter(k => S.sac[k] > 0); if (!ks.length) return;
  const k = ks[rint(0, ks.length - 1)], n = Math.min(S.sac[k], c.nombre || 1); S.sac[k] -= n; if (S.sac[k] <= 0) delete S.sac[k];
  banniereMob(`🧝 ${c.nom} !`); toast(`${m.s.nom} te vole ${O(k).emoji} ${O(k).nom} ×${n} ! Rattrape-le !`); m.vole = { k, n }; m.fuite = 5; majHUD();
}
function ko(m) {
  S.hp = 0; P.etat = "ko"; P.et = 0; son("ko"); fanfare("ko"); secouer(.5);
  const K2 = D.config.ko, gardeOr = Math.floor((S.sacOr || 0) * (1 - K2.perte_loot / 100)), perdu = {};
  for (const [k, n] of Object.entries(S.sac)) { let g = 0; for (let i = 0; i < n; i++) if (!chance(K2.perte_loot)) g++; if (n - g) perdu[k] = n - g; if (g) S.sac[k] = g; else delete S.sac[k]; }
  S.sacOr = gardeOr; const frais = Math.min(S.or, K2.frais_par_niveau * S.niv); S.or -= frais; S.stats.ko++;
  for (const o of mobs) { o.aggro = false; o.etat = "erre"; }
  setTimeout(() => transition(() => {
    const s = st(); S.hp = Math.max(1, Math.round(s.hpMax * K2.hp_retour / 100)); S.mp = Math.ceil(s.mpMax / 2); P.poison = null; P.buff = null; P.etat = "libre"; P.invuln = 2;
    entrerCarte("hopital_firstia", 4.5, 5.6); majHUD(); sauver(true);
    dire("💀 K.O.", `${m ? m.s.nom + " t'a mis K.O. !" : "Tu t'effondres..."}\n\n🏥 Tu te réveilles à l'hôpital de Firstia avec ${K2.hp_retour} % de tes HP.\n📉 Tu perds ${K2.perte_loot} % du butin de ton sac${Object.keys(perdu).length ? " (" + Object.entries(perdu).map(([k, n]) => `${O(k).emoji}×${n}`).join(" ") + ")" : ""}.\n💸 Frais d'hôpital : ${frais} or.`);
  }, 700), 1400);
}

// ----- Mise à jour du combat (joueur + monstres + projectiles)
function majJoueurAction(dt, ix, iy) {
  const s = sc(), stl = styleArme(); SCt -= dt;
  if (P.esqT > 0) P.esqT -= dt;
  // endurance
  if (P.enduT > 0) P.enduT -= dt; else P.endu = Math.min(100, P.endu + 38 * dt);
  for (const k in P.recharges) if (P.recharges[k] > 0) P.recharges[k] -= dt;
  if (P.antidote > 0) P.antidote -= dt;
  if (P.buff && (P.buff.t -= dt) <= 0) P.buff = null;
  if (P.poison) { P.poison.tick -= dt; if (P.poison.tick <= 0) { P.poison.tick = 1.5; S.hp -= P.poison.deg; texte(P.x, P.y - 1.2, "-" + P.poison.deg, "#a8e070"); if (S.hp <= 0) { ko(null); return; } majHUD(); } if ((P.poison.t -= dt) <= 0) P.poison = null; }
  if (P.regen) { P.regen.tick -= dt; if (P.regen.tick <= 0) { P.regen.tick = 1.5; S.hp = Math.min(s.hpMax, S.hp + P.regen.hp); majHUD(); } if ((P.regen.t -= dt) <= 0) P.regen = null; }
  if (s.regen && enCombatAction()) { P.regT = (P.regT || 0) + dt; if (P.regT >= 1.5) { P.regT = 0; S.hp = Math.min(s.hpMax, S.hp + s.regen); } }
  if (P.comboT > 0) P.comboT -= dt; if (P.buf > 0) P.buf -= dt; if (P.cdT > 0) P.cdT -= dt;
  if (P.btn) P.btnT += dt;
  // recul
  if (P.kx || P.ky) { bouge(P, P.kx * dt, P.ky * dt); P.kx *= Math.pow(.0005, dt); P.ky *= Math.pow(.0005, dt); if (Math.hypot(P.kx, P.ky) < .05) P.kx = P.ky = 0; }
  const l = Math.hypot(ix, iy), dirIn = l > .15; if (l > 1) { ix /= l; iy /= l; }
  let vit = 4.2 * (1 + Math.min(.2, ((s.initiative || 2) - 2) * .02));
  switch (P.etat) {
    case "ko": P.moving = false; return;
    case "roulade": P.et += dt; bouge(P, P.rx * 6.2 * dt * (1 - P.et / P.ed * .5), P.ry * 6.2 * dt * (1 - P.et / P.ed * .5)); P.anim += dt * 16; P.moving = true; if (P.et >= P.ed) { P.etat = "libre"; } return;
    case "touche": P.et += dt; P.moving = false; if (P.et >= P.ed) P.etat = "libre"; return;
    case "attaque": P.et += dt; if (!stl.tir && P.et < P.ed * .4) bouge(P, Math.cos(P.ang) * 1.6 * dt, Math.sin(P.ang) * 1.6 * dt);
      if (!P.frappe && P.et >= P.ed * .45) { P.frappe = true; frappeJoueur(); }
      if (P.et >= P.ed) { P.etat = "libre";
        if (P.finCombo) { P.combo = 0; P.comboT = 0; P.cdT = P.cdMax = stl.fin; P.finCd = true; }
        else { P.combo = P.coupI + 1; P.cdT = P.cdMax = stl.delai; P.comboT = stl.delai + .6; P.finCd = false; } }
      P.moving = false; vit = 0; break;
    case "competence": P.et += dt; P.moving = false; if (P.effet) P.effet.t += dt; if (P.et >= P.ed) { P.etat = "libre"; P.effet = null; } vit = 0; break;
    case "charge": P.charge = Math.min(1.3, P.charge + dt); vit = 1.2; if (P.charge > .55 && P.charge - dt <= .55 || P.charge >= 1.1 && P.charge - dt < 1.1) { son("pick"); for (let i = 0; i < 6; i++) emettre("etincelle", P.x + rnd(-.4, .4), P.y - .5, { vy: -rnd(.4, 1), vie: .5 }); } if (dirIn) P.ang = Math.atan2(iy, ix); break;
    case "boit": case "aiguise": P.et += dt; vit = P.etat === "boit" ? 1.6 : 0; if (P.et >= P.ed) { finObjet(); P.etat = "libre"; } if (P.etat === "aiguise" && Math.random() < dt * 14) emettre("etincelle", P.x + .4 * Math.cos(P.ang), P.y - .3, { vy: -rnd(.3, 1), vx: rnd(-1, 1), vie: .4 }); break;
  }
  if (P.etat === "libre") {
    if (P.bufComp !== undefined) { const i = P.bufComp; P.bufComp = undefined; competence(i); }
    else if (stl.charge && P.btn && P.btnT > .22 && P.buf <= 0 && (P.cdT || 0) <= 0) { P.etat = "charge"; P.charge = 0; P.combo = 0; P.comboT = 0; }
    else if (P.buf > 0 && (P.cdT || 0) <= 0) lancerAttaque();
  }
  P.moving = dirIn && vit > 0;
  if (P.moving) {
    bouge(P, ix * vit * dt, iy * vit * dt);
    if (P.etat !== "charge") { P.ang = Math.atan2(iy, ix); P.dir = dirDeAng(P.ang); } P.anim += dt * 10 * vit / 4.2;
    P.pas -= dt; if (P.pas <= 0) { P.pas = .22; const tt = map.g[Math.floor(P.y)]?.[Math.floor(P.x)];
      if (tt === T.HAUTE) for (let i = 0; i < 3; i++) emettre("herbe", P.x + rnd(-.3, .3), P.y + .2, { vx: rnd(-.8, .8), vy: -rnd(.8, 1.6), vie: .5, rot: rnd(0, 6) });
      else if (!map.interieur) emettre("poussiere", P.x + rnd(-.15, .15), P.y + .3, { vie: .45 }); }
  }
}
function majMobs(dt) {
  const pv = dansVillage(map, Math.floor(P.x), Math.floor(P.y)) || map.interieur;
  for (const m of mobs) {
    if (!m.s) initMob(m);
    m.anim += dt * (m.etat === "poursuit" ? 7 : 4); if (m.alerte > 0) m.alerte -= dt; if (m.flash > 0) m.flash -= dt;
    if (m.mort !== undefined) { m.mort -= dt; continue; }
    if (m.apparition > 0) { m.apparition -= dt; continue; }
    // états (poison, saignement, brûlure)
    for (const k in m.st) { const e = m.st[k]; e.tick -= dt; if (e.tick <= 0) { e.tick = 1.5; m.hp -= e.deg; texte(m.x, m.y - 1, "" + e.deg, k === "poison" ? "#a8e070" : k === "brulure" ? "#ff9a4a" : "#ff6a6a"); if (m.hp <= 0) { tuerMob(m); break; } } if ((e.t -= dt) <= 0) delete m.st[k]; }
    if (m.hp <= 0) continue;
    if (m.buff && (m.buff.t -= dt) <= 0) m.buff = null; if (m.malus && (m.malus.t -= dt) <= 0) m.malus = null; if (m.rageT !== undefined && (m.rageT -= dt) <= 0) { m.rage = 0; m.malusDef = 0; m.rageT = undefined; }
    for (const c of m.s.competences) { if (c.cdT > 0) c.cdT -= dt; if (c.tT > 0) c.tT -= dt; }
    // recul
    if (m.kx || m.ky) { bouge(m, m.kx * dt, m.ky * dt, .28); m.kx *= Math.pow(.002, dt); m.ky *= Math.pow(.002, dt); if (Math.hypot(m.kx, m.ky) < .05) m.kx = m.ky = 0; }
    if (m.stun > 0) { m.stun -= dt; if (Math.random() < dt * 4) emettre("eclat", m.x + rnd(-.3, .3), m.y - 1.1, { vy: -.4, vie: .5, c: "#ffe680" }); continue; }
    const d = Math.hypot(P.x - m.x, P.y - m.y), pat = m.pat, vue = m.s.boss ? 7.5 : m.rare ? 6 : 5;
    const agressif = AGRESSIFS.has(m.type) || m.s.boss || m.garde;
    if (m.fuite > 0) { m.fuite -= dt; const k = 3 * dt / Math.max(.2, d); bouge(m, (m.x - P.x) * k, (m.y - P.y) * k, .28); m.face = m.x > P.x ? 1 : -1; if (m.fuite <= 0 && m.vole) m.aggro = true; continue; }
    if (!m.aggro && agressif && d < vue && !pv && P.etat !== "ko") { provoquer(m); son("alerte"); }
    if (m.aggro && (pv || d > 14 || Math.hypot(m.x - m.ox, m.y - m.oy) > 18 || P.etat === "ko")) { m.aggro = false; m.etat = "erre"; }
    if (!m.aggro) {
      m.t -= dt; if (m.t <= 0) { m.t = rnd(1, 3); const a = rnd(0, 6.28), go = Math.random() < .6; m.vx = go ? Math.cos(a) : 0; m.vy = go ? Math.sin(a) : 0; if (Math.hypot(m.x - m.ox, m.y - m.oy) > 4) { const k = Math.hypot(m.ox - m.x, m.oy - m.y); m.vx = (m.ox - m.x) / k; m.vy = (m.oy - m.y) / k; } }
      if (m.chef && m.chef.hp > 0) { const k = Math.hypot(m.chef.x - m.x, m.chef.y - m.y); if (k > 1.8) { m.vx = (m.chef.x - m.x) / k; m.vy = (m.chef.y - m.y) / k; } }
      bouge(m, m.vx * 1.1 * dt, m.vy * 1.1 * dt, .28); if (m.vx) m.face = m.vx < 0 ? -1 : 1; continue;
    }
    if (m.etat === "erre") m.etat = "poursuit";
    const vitesse = pat.vit * (m.rage ? 1.25 : 1) * (m.s.boss ? .9 : 1);
    m.ang = Math.atan2(P.y - m.y, P.x - m.x);
    if (m.etat === "poursuit") {
      m.cd -= dt;
      const portee = pat.k === "zone" ? pat.rayon * .8 : pat.k === "saut" ? pat.portee : pat.k === "coup" ? pat.portee : pat.k === "tir" ? pat.portee : pat.k === "mix" ? pat.portee + 1 : pat.portee;
      const loin = pat.distance && d < pat.distance;
      if (d > Math.min(portee, 1.1) * .9 || loin) { const sens = loin ? -1 : 1; const k = vitesse * dt / Math.max(.1, d) * sens; if (d > .9 || loin) bouge(m, (P.x - m.x) * k, (P.y - m.y) * k, pat.vole ? .15 : .28); }
      m.face = P.x < m.x ? -1 : 1;
      if (m.cd <= 0 && d <= portee + .2) decisionMob(m, d);
    } else if (m.etat === "prep") {
      m.et -= dt; if (m.atq.suivre) { m.atq.ang = m.ang; if (m.atq.k === "saut") { const dd = Math.min(m.atq.portee, d); m.atq.tx = m.x + Math.cos(m.ang) * dd; m.atq.ty = m.y + Math.sin(m.ang) * dd; } }
      if (m.et <= 0) { m.etat = "act"; m.et = m.atq.act || 0; m.atq.touche = false; m.atq.x0 = m.x; m.atq.y0 = m.y; if (m.atq.k === "ruee") son("swing"); if (m.atq.k === "tir") { tirer({ de: "m", m, k: m.type === "bonhomme_neige" ? "neige" : "sort", x: m.x, y: m.y - .4, ang: m.atq.ang, v: 8, portee: 8, base: m.atq.base }); m.et = 0; } }
    } else if (m.etat === "act") {
      const A = m.atq; m.et -= dt;
      if (A.k === "ruee") { const sp = A.portee / Math.max(.1, A.act); bouge(m, Math.cos(A.ang) * sp * dt, Math.sin(A.ang) * sp * dt, A.vole ? .15 : .28); if (!A.touche && Math.hypot(P.x - m.x, P.y - m.y) < m.r + .45) { A.touche = true; blesserJoueur(m, A.base, A.o); } }
      if (A.k === "saut") { const k = 1 - Math.max(0, m.et) / A.act; m.x = A.x0 + (A.tx - A.x0) * k; m.y = A.y0 + (A.ty - A.y0) * k; m.haut = Math.sin(k * Math.PI) * (m.s.boss ? 2.2 : 1); }
      if (m.et <= 0) {
        if (A.k === "saut") { m.haut = 0; if (solide(map, Math.floor(m.x), Math.floor(m.y))) { m.x = A.x0; m.y = A.y0; } if (!A.nul && Math.hypot(P.x - m.x, P.y - m.y) < A.rayon + .3) blesserJoueur(m, A.base, { ...A.o, fort: m.s.boss }); onde(m.x, m.y, A.rayon, "#ffffffaa"); secouer(m.s.boss ? .5 : .12); if (m.s.boss) son("boum"); for (let i = 0; i < 10; i++) emettre("poussiere", m.x + rnd(-A.rayon, A.rayon), m.y + rnd(-.4, .4), { vie: .6 }); }
        if (A.k === "zone" && !A.nul) { if (Math.hypot(P.x - m.x, P.y - m.y) < A.rayon + .3) blesserJoueur(m, A.base, { ...A.o, fort: A.rayon > 2 }); onde(m.x, m.y, A.rayon, A.o.poison ? "#a8e070" : "#ffffffaa"); secouer(A.rayon > 2 ? .35 : .1); son(A.rayon > 2 ? "boum" : "swing"); if (A.o.poison) for (let i = 0; i < 14; i++) emettre("bulle", m.x + rnd(-A.rayon, A.rayon) * .8, m.y + rnd(-A.rayon, A.rayon) * .5, { vy: -rnd(.2, .6), vie: 1 }); }
        if (A.k === "coup") { const dx = P.x - m.x, dy = P.y - m.y; if (Math.hypot(dx, dy) < A.portee + .35 && angDiff(Math.atan2(dy, dx), A.ang) < A.angle / 2 + .2) blesserJoueur(m, A.base, A.o); son("swing"); onde(m.x + Math.cos(A.ang) * A.portee * .5, m.y + Math.sin(A.ang) * A.portee * .5, A.portee * .6, "#ffffff66"); }
        if (A.soin) { m.hp = Math.min(m.s.hpMax, m.hp + A.soin); texte(m.x, m.y - 1.4, "+" + A.soin, "#8fe39a", true); for (let i = 0; i < 12; i++) emettre("eclat", m.x + rnd(-.6, .6), m.y - rnd(0, 1.2), { vy: -rnd(.5, 1), vie: .8, c: "#8fe39a" }); }
        m.etat = "recup"; m.et = A.recup;
      }
    } else if (m.etat === "recup") { m.et -= dt; if (m.et <= 0) { m.etat = "poursuit"; m.cd = rnd(pat.cd[0], pat.cd[1]) * (m.rage ? .75 : 1); } }
  }
  // séparation des monstres
  for (let i = 0; i < mobs.length; i++) for (let j = i + 1; j < mobs.length; j++) { const a = mobs[i], b = mobs[j]; if (a.hp <= 0 || b.hp <= 0) continue; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r; if (d < min && d > .001) { const k = (min - d) / d * .25; if (a.etat !== "act") bouge(a, -dx * k, -dy * k, .28); if (b.etat !== "act") bouge(b, dx * k, dy * k, .28); } }
  mobs = mobs.filter(m => m.mort === undefined || m.mort > 0);
}
// Le monstre choisit son attaque (et ses compétences du bot)
function decisionMob(m, d) {
  const pat = m.pat, s = m.s, pct = m.hp / s.hpMax * 100;
  for (const c of s.competences) {
    if (c.type === "invocation") { const seuil = (c.seuils || []).find(x => pct < x && !c.seuils_faits.includes(x)), per = c.tous_les && c.tT <= 0; if (seuil !== undefined || per) { if (seuil !== undefined) c.seuils_faits.push(seuil); c.tT = (c.tous_les || 4) * TOUR; const n = pct < (c.seuil_bas || 0) ? c.nombre_bas : c.nombre; banniereMob(`📯 ${c.nom} !`); for (let i = 0; i < n; i++) ajouterGarde(m, { nom: c.garde.nom, hp: c.garde.hp, atk: c.garde.atk, def: 0, niveau: s.niveau }, true); return preparer(m, { k: "zone", rayon: 1.2, prep: .6, recup: .6, base: 0, o: {}, nul: true }); } }
    if (c.type === "poison_periodique" && c.tT <= 0) { c.tT = (c.tous_les || 3) * TOUR; banniereMob(`☠️ ${c.nom} !`); return preparer(m, { k: "zone", rayon: 2.2, prep: 1, recup: 1, base: c.degats || 0, o: { poison: c.poison, duree: c.duree } }); }
    if (c.type === "soin_self" && !c.utilise && pct < c.seuil) { c.utilise = !!c.une_fois; if (!c.une_fois) c.seuil = c.seuil / 2; banniereMob(`💚 ${c.nom}`); return preparer(m, { k: "zone", rayon: .1, prep: 1.1, recup: .4, base: 0, o: {}, soin: c.soin, nul: true }); }
    if (c.type === "buff_renfort" && pct < c.seuil && c.cdT <= 0) { c.cdT = (c.recharge || 3) * TOUR; m.buff = { pct: c.atk_bonus, t: (c.duree || 2) * TOUR }; banniereMob(`🐺 ${c.nom} ! (+${c.atk_bonus} % ATK)`); if (c.renfort && chance(c.renfort_chance)) ajouterGarde(m, { nom: c.renfort.nom, hp: c.renfort.hp, atk: c.renfort.atk, def: 0, niveau: s.niveau }, true); return preparer(m, { k: "zone", rayon: .1, prep: .8, recup: .3, base: 0, o: {}, nul: true }); }
    if (c.type === "absorption" && pct < c.seuil && c.cdT <= 0) { const g = mobs.filter(o => o.chef === m && o.hp > 0); if (g.length) { c.cdT = (c.recharge || 3) * TOUR; for (const o of g) { o.hp = 0; o.mort = .4; } const h = g.length * c.soin_par_garde; banniereMob(`🫧 ${c.nom} ! (+${h} HP)`); return preparer(m, { k: "zone", rayon: 1.5, prep: .9, recup: .5, base: 0, o: {}, soin: h }); } }
  }
  const spec = s.competences.find(c => c.type === "attaque_speciale" && c.cdT <= 0 && chance(c.chance));
  const vol = s.competences.find(c => c.type === "vol");
  let k = pat.k; if (k === "mix") k = d < 1.8 ? (chance(50) ? "coup" : "zone") : "ruee";
  const base = spec ? spec.degats : s.atk, o = { vol: vol || null };
  if (spec) { spec.cdT = (spec.recharge || 2) * TOUR; banniereMob(`💥 ${spec.nom} !`); }
  const fact = spec ? 1.35 : 1, A = { k, base, o, portee: (pat.portee || 2) * (spec && k === "ruee" ? 1.3 : 1), rayon: (pat.rayon || 1.2) * (spec ? 1.3 : 1), angle: pat.angle || 1.9, prep: pat.prep * fact * (m.rage ? .8 : 1), act: pat.act || .3, recup: pat.recup, vole: pat.vole };
  if (k === "ruee") A.portee = Math.min(A.portee, d + 1.2);
  if (k === "saut") { const dd = Math.min(A.portee, d); A.tx = m.x + Math.cos(m.ang) * dd; A.ty = m.y + Math.sin(m.ang) * dd; A.suivre = m.s.boss; A.act = pat.act; }
  if (k === "coup" || k === "tir") A.suivre = true;
  return preparer(m, A);
}
function preparer(m, A) { A.ang = m.ang; A.recup = A.recup || .6; m.atq = A; m.etat = "prep"; m.et = A.prep || .5; if (A.nul) { A.base = 0; } }
function verifierCompetencesMob(m) {
  const pct = m.hp / m.s.hpMax * 100;
  for (const c of m.s.competences) if (c.type === "rage" && !c.utilise && pct < c.seuil) { c.utilise = true; m.rage = c.atk_bonus; m.malusDef = c.def_malus || 0; m.rageT = (c.duree || 3) * TOUR * 2; banniereMob(`😡 ${c.nom} ! ${m.s.nom} est enragé !`); secouer(.3); }
}
function majProjectiles(dt) {
  for (const p of projs) {
    const st2 = Math.hypot(p.vx, p.vy) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.dist += st2; p.ang = Math.atan2(p.vy, p.vx);
    if (p.dist > p.portee || solide(map, Math.floor(p.x), Math.floor(p.y + .35))) { p.fini = true; for (let i = 0; i < 4; i++) emettre("eclat", p.x, p.y, { vx: rnd(-1, 1), vy: rnd(-1, 1), vie: .25, c: p.col || "#fff" }); continue; }
    if (p.de === "p") { for (const m of mobs) { if (m.hp <= 0 || m.apparition > 0 || p.deja.has(m)) continue; if (Math.hypot(m.x - p.x, m.y - .35 - p.y) < m.r + p.r) { p.deja.add(m); frapperMob(m, p.mult, p.o); if (p.o.explosion) { for (const o2 of [...mobs]) if (o2 !== m && o2.hp > 0 && Math.hypot(o2.x - p.x, o2.y - .35 - p.y) < p.o.explosion + o2.r) frapperMob(o2, p.mult * .6, { ...p.o, explosion: 0 }); onde(p.x, p.y + .35, p.o.explosion, "#d8a8ff"); secouer(.12); p.fini = true; break; } if (!p.o.perce) { p.fini = true; break; } } } }
    else if (Math.hypot(P.x - p.x, P.y - .35 - p.y) < .4 + p.r) { p.fini = true; blesserJoueur(p.m, p.base, {}); for (let i = 0; i < 6; i++) emettre("eclat", p.x, p.y, { vx: rnd(-1.5, 1.5), vy: rnd(-1.5, 1.5), vie: .3, c: "#fff" }); }
    if (p.k === "orbe" || p.k === "sort") emettre("eclat", p.x, p.y, { vie: .25, c: p.col || "#b8a8ff" });
  }
  projs = projs.filter(p => !p.fini);
}
function majTextes(dt) { for (const t of textes) { t.a += dt; if (!t.onde) t.y -= dt * (t.gros ? .9 : 1.3); } textes = textes.filter(t => t.a < t.vie); if (secousse > 0) secousse = Math.max(0, secousse - dt * 1.6); fileT -= dt; if (fileT <= 0 && fileToasts.length) { toast(fileToasts.shift()); fileT = 1.7; } }

// ----- Dessin du combat
function dessinerAlertes(camX, camY, time) {
  for (const m of mobs) {
    if (m.etat !== "prep" || !m.atq || m.atq.nul) continue; const A = m.atq, k = 1 - Math.max(0, m.et) / (A.prep || .5), x = m.x * TS - camX, y = m.y * TS - camY;
    ctx.save(); ctx.globalAlpha = .18 + k * .3; ctx.fillStyle = A.o?.poison ? "#7ad04a" : "#ff3a2a"; ctx.strokeStyle = A.o?.poison ? "#c8ff8a" : "#ff8a6a"; ctx.lineWidth = 2;
    ctx.beginPath();
    if (A.k === "zone") ctx.arc(x, y, A.rayon * TS, 0, 7);
    else if (A.k === "saut") ctx.arc(A.tx * TS - camX, A.ty * TS - camY, A.rayon * TS, 0, 7);
    else if (A.k === "coup") { ctx.moveTo(x, y); ctx.arc(x, y, A.portee * TS, A.ang - A.angle / 2, A.ang + A.angle / 2); ctx.closePath(); }
    else { const L = (A.k === "tir" ? 7 : A.portee + .4) * TS, w = (A.k === "tir" ? .25 : m.r + .2) * TS; ctx.translate(x, y); ctx.rotate(A.ang); ctx.rect(0, -w, L, w * 2); }
    ctx.fill(); ctx.globalAlpha = .7; ctx.stroke();
    if (A.k === "zone" || A.k === "saut") { ctx.globalAlpha = .35; ctx.beginPath(); ctx.arc(A.k === "saut" ? A.tx * TS - camX : x, A.k === "saut" ? A.ty * TS - camY : y, A.rayon * TS * k, 0, 7); ctx.fill(); }
    ctx.restore();
  }
}
function dessinerProjectiles(camX, camY, time) {
  const u = TS / 32;
  for (const p of projs) { const x = p.x * TS - camX, y = p.y * TS - camY; ctx.save(); ctx.translate(x, y); ctx.rotate(p.ang);
    if (p.k === "fleche" || p.k === "carreau") { ctx.strokeStyle = "#8b5e34"; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(-10 * u, 0); ctx.lineTo(6 * u, 0); ctx.stroke(); ctx.fillStyle = S.fleches?.type === "feu" ? "#ff7a2a" : "#ddd"; ctx.beginPath(); ctx.moveTo(9 * u, 0); ctx.lineTo(4 * u, -3 * u); ctx.lineTo(4 * u, 3 * u); ctx.fill(); ctx.fillStyle = "#e8e8e8"; ctx.fillRect(-11 * u, -2.5 * u, 4 * u, 1.5 * u); ctx.fillRect(-11 * u, 1 * u, 4 * u, 1.5 * u); }
    else if (p.k === "neige") { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, 6 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#cfe0f0"; ctx.beginPath(); ctx.arc(2 * u, 2 * u, 3 * u, 0, 7); ctx.fill(); }
    else { const c = p.col || (p.de === "m" ? "#ff6a8a" : "#b8a8ff"); ctx.fillStyle = c + "55"; ctx.beginPath(); ctx.arc(0, 0, 10 * u, 0, 7); ctx.fill(); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, 5 * u, 0, 7); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-1 * u, -1 * u, 2 * u, 0, 7); ctx.fill(); }
    ctx.restore(); }
}
function dessinerTextes(camX, camY) {
  const u = TS / 32;
  for (const t of textes) { const k = t.a / t.vie, x = t.x * TS - camX, y = t.y * TS - camY;
    if (t.onde) { ctx.globalAlpha = (1 - k) * .8; ctx.strokeStyle = t.col; ctx.lineWidth = 4 * u * (1 - k); ctx.beginPath(); ctx.ellipse(x, y, t.r * TS * (.4 + k * .7), t.r * TS * (.4 + k * .7) * .6, 0, 0, 7); ctx.stroke(); continue; }
    ctx.globalAlpha = k < .7 ? 1 : (1 - k) / .3; const sz = (t.gros ? 15 : 11) * u * (k < .12 ? 1 + (.12 - k) * 4 : 1);
    ctx.font = `900 ${sz}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 3 * u; ctx.strokeStyle = "#000c"; ctx.strokeText(t.t, x, y); ctx.fillStyle = t.col; ctx.fillText(t.t, x, y); }
  ctx.globalAlpha = 1;
}
// Effets autour du joueur (coup d'arme, charge, objet)
function dessinerEffetsJoueur(x, y, time) {
  const u = TS / 32, stl = styleArme();
  if (P.etat === "attaque" && !stl.tir) { const c = P.coup || {}, zone = !!c.zone, ang = zone ? 6.28 : (c.angle || stl.angle), k = Math.min(1, P.et / (P.ed * .55)), a0 = P.ang - ang / 2, a1 = a0 + ang * k, R = (c.zone || c.portee || stl.portee) * TS;
    ctx.save(); ctx.globalAlpha = .55 * (1 - Math.max(0, P.et / P.ed - .55) / .45); const tr = tranchantInfo(); ctx.strokeStyle = P.finCombo || P.niveauCharge >= 1 ? "#ffd76a" : tr ? tr.couleur.hex || "#fff" : "#fff"; ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) { ctx.lineWidth = (6 - i * 2) * u * (stl.lourd || P.finCombo ? 1.6 : 1); ctx.globalAlpha *= .8; ctx.beginPath(); ctx.arc(x, y - 6 * u, R * (.75 + i * .1), Math.max(a0, a1 - (zone ? 6.28 : 1.6)), a1); ctx.stroke(); } ctx.restore(); }
  if (P.etat === "charge") { const niv = P.charge >= 1.1 ? 2 : P.charge >= .55 ? 1 : 0, c = ["#ffffff", "#ffd76a", "#ff7a2a"][niv]; ctx.save(); ctx.globalAlpha = .35 + Math.sin(time * 20) * .15; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y - 6 * u, (12 + niv * 4) * u, 0, 7); ctx.fill(); ctx.restore(); }
  if (P.etat === "competence" && P.effet) { const k = P.effet.t / .38; ctx.save(); ctx.globalAlpha = .6 * (1 - k); ctx.strokeStyle = P.effet.col; ctx.lineWidth = 5 * u; ctx.beginPath(); ctx.arc(x, y - 6 * u, (P.effet.toutes ? 2.5 : 1.2) * TS * (.3 + k), 0, 7); ctx.stroke(); ctx.restore(); }
  if (P.etat === "boit" || P.etat === "aiguise") { const k = P.et / P.ed; ctx.fillStyle = "#000a"; ctx.fillRect(x - 12 * u, y - 36 * u, 24 * u, 4 * u); ctx.fillStyle = "#8fe39a"; ctx.fillRect(x - 12 * u, y - 36 * u, 24 * u * k, 4 * u); ctx.font = `${12 * u}px system-ui`; ctx.textAlign = "center"; ctx.fillText(P.etat === "boit" ? O(P.objBu).emoji : "🪨", x, y - 42 * u); }
  if (P.poison && Math.random() < .1) emettre("bulle", P.x + rnd(-.3, .3), P.y - .8, { vy: -.6, vie: .6 });
}
function dessinerBarreMob(m, x, y) {
  if (m.hp <= 0 || (!m.aggro && m.hp >= m.s.hpMax) || m.s.boss) return; const u = TS / 32, w = (m.garde ? 22 : 30) * u, k = Math.max(0, m.hp / m.s.hpMax), yy = y - (m.r > .45 ? 40 : 30) * u;
  ctx.fillStyle = "#000b"; ctx.fillRect(x - w / 2 - 1, yy - 1, w + 2, 5 * u + 2); ctx.fillStyle = m.rage ? "#ff7a2a" : m.rare ? "#ffd76a" : "#e8453a"; ctx.fillRect(x - w / 2, yy, w * k, 5 * u);
  const ic = (m.st.poison ? "☠️" : "") + (m.st.saignement ? "🩸" : "") + (m.st.brulure ? "🔥" : "") + (m.stun > 0 ? "💫" : "") + (m.rage ? "😡" : ""); if (ic) { ctx.font = `${8 * u}px system-ui`; ctx.textAlign = "center"; ctx.fillText(ic, x, yy - 5 * u); }
}

// ----- Boutons et barres
let comboAff = "";
function majCombo() {
  if (!S || !map) return; const stl = styleArme(), n = stl.coups.length, ab = $("abtn");
  const cd = P.cdT > 0 && P.cdMax ? Math.min(1, P.cdT / P.cdMax) : 0; ab.style.setProperty("--cd", cd.toFixed(3)); ab.classList.toggle("fincd", !!(P.finCd && P.cdT > 0));
  const faits = P.etat === "attaque" ? P.coupI + 1 : P.comboT > 0 ? P.combo : 0, cle = n + ":" + faits + ":" + (P.finCd && P.cdT > 0 ? 1 : 0) + ":" + (P.etat === "attaque" && P.finCombo ? 1 : 0);
  const cb = $("combo"), cache = $("actions").classList.contains("hidden") || $("hud").classList.contains("hidden"); if (cb.style.display !== (cache ? "none" : "")) cb.style.display = cache ? "none" : "";
  if (cle === comboAff) return; comboAff = cle;
  cb.innerHTML = n > 1 ? Array.from({ length: n }, (_, i) => `<i class="${i < faits ? (P.finCombo && P.etat === "attaque" ? "or" : "on") : ""}${i === n - 1 ? " der" : ""}"></i>`).join("") : "";
  cb.classList.toggle("recharge", !!(P.finCd && P.cdT > 0));
}
function majBoutons(force) {
  if (!S) return; const dehors = !map?.interieur, combat = enCombatAction(), c = cible();
  $("actions").classList.toggle("hidden", !dehors && !combat);
  const a = $("abtn"), lab = c && !combat ? (c.pnj ? "💬" : c.porte ? "🚪" : c.spot ? "🌿" : "A") : (dehors ? "⚔️" : "A"); if (a.textContent !== lab) a.textContent = lab;
  a.classList.toggle("glow", !!(c && !combat));
  const sk = actionsSpeciales().slice(0, 4), box = $("skills");
  if (force || box.childElementCount !== sk.length || box.dataset.cle !== sk.map(x => x.id).join()) { box.innerHTML = ""; box.dataset.cle = sk.map(x => x.id).join(); sk.forEach((c2, i) => { const b = document.createElement("button"); b.className = "skill"; b.innerHTML = `<span>${(c2.nom.match(/\p{Extended_Pictographic}/u) || ["✨"])[0]}</span><small>${c2.mp}</small><i></i>`; b.title = c2.nom; b.addEventListener("pointerdown", e => { e.preventDefault(); competence(i); }); box.appendChild(b); }); }
  [...box.children].forEach((b, i) => { const c2 = sk[i], r = P.recharges[c2.id] || 0, tot = recharge(c2); b.querySelector("i").style.height = r > 0 ? (100 * r / tot) + "%" : "0"; b.classList.toggle("off", S.mp < c2.mp); });
  const k = objetActuel(), oi = $("bObjI"), on = $("bObjN");
  const ic = k ? (k === "_aiguiser" ? "🪨" : O(k).emoji) : "∅", n = k ? (k === "_aiguiser" ? (tranchantInfo()?.couleur.emoji || "") : "×" + S.inv[k]) : "";
  if (oi.textContent !== ic) oi.textContent = ic; if (on.textContent !== n) on.textContent = n;
  const ed = $("hend"); ed.style.width = P.endu + "%"; ed.parentElement.classList.toggle("bas", P.endu < 25);
  // barre de boss
  const boss = mobs.find(m => m.s?.boss && m.aggro && m.hp > 0), bb = $("bossbar");
  if (boss) { bb.classList.remove("hidden"); $("bossnom").textContent = `👑 ${boss.s.nom}${boss.rage ? " 😡" : ""}`; $("bosshp").style.width = (100 * boss.hp / boss.s.hpMax) + "%"; } else bb.classList.add("hidden");
}
function refusConso(o) {
  if (S.niv < (o.niveau || 1)) return `Il faut être niveau ${o.niveau}.`;
  if (o.classes && !o.classes.includes(S.classe)) return `Réservé à : ${o.classes.map(c => D.classes[c]?.nom || c).join(", ")}.`;
  if (o.effet?.fleches && !st().passif.fleches) return "Il faut un arc ou une arbalète équipé.";
  if (o.event === "noel" && !noelActif() && o.type !== "consommable") return "Seulement pendant Noël.";
  return null;
}
function appliquerConso(o, c) {
  const s = st(), e = o.effet || {}, out = [];
  if (e.soin_pct) { const av = S.hp; S.hp = Math.min(s.hpMax, S.hp + Math.max(e.soin_min || 0, Math.round(s.hpMax * e.soin_pct / 100))); out.push(`+${S.hp - av} HP`); }
  if (e.mana_pct) { const av = S.mp; S.mp = Math.min(s.mpMax, S.mp + Math.max(e.mana_min || 0, Math.round(s.mpMax * e.mana_pct / 100))); out.push(`+${S.mp - av} MP`); }
  if (e.antidote) { if (c) { c.poisonJoueur = null; c.antidote = true; } out.push("poison soigné" + (c ? " et protection jusqu'à la fin du combat" : "")); }
  if (e.fleches) { S.fleches = { ...e.fleches }; out.push(`${e.fleches.nombre} flèches ${({ feu: "de feu 🔥", poison: "empoisonnées ☠️", glace: "de glace ❄️" })[e.fleches.type] || "renforcées"} prêtes`); }
  if (e.huile) { S.huile = { ...e.huile }; out.push(`tes coups peuvent empoisonner (${e.huile.combats} prochains monstres)`); }
  if (e.buff_atk && c) { c.buffJoueur = { pct: e.buff_atk, tours: e.duree }; out.push(`+${e.buff_atk} % d'ATK pendant ${fmtS(e.duree * TOUR)} s`); }
  if (e.sac_bonus) { S.sacBonus = (S.sacBonus || 0) + e.sac_bonus; out.push(`+${e.sac_bonus} places dans ton sac, pour toujours`); }
  return out.join(", ") || "aucun effet";
}
function multEcartXp(nj, nm) { const E = D.config.xp_ecart, e = nj - nm; if (e < 0) return 1 + Math.min(E.bonus_max, E.bonus_par_niveau * -e) / 100; if (e >= E.zero_ecart) return 0; if (e >= E.malus_50_ecart) return .5; return 1; }
function tirerLoot(loot, mult = 1) { const out = {}; for (const l of loot) if (chance(Math.min(100, l.chance * mult))) out[l.objet] = (out[l.objet] || 0) + rint(l.min, l.max); return out; }

// ---------------------------------------------------------------- INTRODUCTION (début de l'histoire) ET DIDACTICIEL GUIDÉ
const INTRO = [
  "Il y a cent ans, au plus profond de la Forêt de l'Éveil, battait le Cœur de l'Éveil : un cristal né de trois pierres, l'Eau, la Forêt et l'Air.",
  "Tant qu'il battait, la forêt vivait en paix. Les rivières chantaient, les arbres dormaient, et les slimes n'étaient que de petites bêtes rigolotes.",
  "Puis vint la Nuit sans Lune. Personne ne sait ce qui s'est passé cette nuit-là… Au matin, le Cœur avait disparu, et la forêt s'était tue.",
  "Cent ans plus tard, la forêt recommence à murmurer. Les herbes fanent près de la rivière, l'eau a un goût de pierre, et les slimes s'agitent jusqu'aux portes des villages.",
  "Sur la place de Firstia, une vieille statue porte ces mots, à moitié effacés : « Quand la forêt murmure, un héros s'éveille. »",
  "Ce matin, à Firstia, quelqu'un ouvre les yeux. Il s'appelle {nom}… et la forêt murmure."
];
function jouerIntro(fin) {
  const o = $("intro"), t = $("introtxt"); let i = 0; o.classList.remove("hidden"); uiOuverte = true; musique(PREFS.musique ? "nuit" : null);
  const montrer = () => { t.classList.remove("on"); void t.offsetWidth; t.textContent = INTRO[i].replace("{nom}", S.nom); t.classList.add("on"); $("introsuiv").textContent = i < INTRO.length - 1 ? "Suivant ▸" : "⚔️ Se réveiller"; $("intropas").style.visibility = i < INTRO.length - 1 ? "" : "hidden"; };
  const finir = () => { o.classList.add("hidden"); uiOuverte = false; musique(PREFS.musique ? pisteVoulue() : null); if (fin) fin(); };
  $("introsuiv").onclick = () => { if (++i >= INTRO.length) finir(); else { son("pick"); montrer(); } };
  $("intropas").onclick = finir;
  montrer();
}
// Étapes du didacticiel : texte de l'objectif, cible sur la carte (flèche dorée) et bouton à montrer (flèche à l'écran)
const TUTO = [
  { id: "bouger", txt: () => "Glisse ton doigt sur la gauche de l'écran (ou ZQSD / flèches) pour te déplacer.", ui: "joy" },
  { id: "aldric", txt: () => "Va parler à Aldric l'Ancien, le vieil homme près de la fontaine.", cible: () => pnjCible("firstia", "aldric"), ui: () => prochePnj("aldric") ? "abtn" : null },
  { id: "mila", txt: () => "Entre dans l'herboristerie de Mila (la boutique 🧪 au nord de la place) et parle-lui.", cible: () => pnjCible("boutique_firstia", "mila"), ui: () => prochePnj("mila") ? "abtn" : null },
  { id: "sortir", txt: () => "Sors du village par l'est pour rejoindre les Plaines de l'Éveil.", cible: () => ({ map: "plaines" }) },
  { id: "frapper", txt: () => "Un slime ! Approche-toi et appuie sur ⚔️ pour frapper. Appuie plusieurs fois pour enchaîner un combo.", cible: () => slimeTuto(), ui: () => { const m = slimeTuto(); return m && Math.hypot(m.x - P.x, m.y - P.y) < 2.6 ? "abtn" : null; } },
  { id: "rouler", txt: () => P.tutoAlerte ? "⚠️ Zone rouge : le slime va sauter ! Appuie sur 🌀 pour rouler et l'esquiver !" : "Le slime est en colère. Quand une zone rouge apparaît au sol, roule avec 🌀 pour esquiver. Tu peux aussi essayer tout de suite.", cible: () => slimeTuto(), ui: "bRoul" },
  { id: "achever", txt: () => "Bien joué ! Achève le slime. Après le dernier coup d'un combo ★, il y a une petite pause (le cercle sur le bouton).", cible: () => slimeTuto(), ui: "abtn" },
  { id: "potion", txt: () => S.hp < st().hpMax ? "Tu es blessé : appuie sur le bouton vert 🧪 pour boire une potion." : "Le bouton vert 🧪 sert à boire une potion, même en plein combat. Essaie-le !", ui: "bObj" },
  { id: "cueillir", txt: () => "Les herbes qui brillent se ramassent : approche-toi d'une touffe ✨ et appuie sur 🌿.", cible: () => spotTuto(), ui: () => { const sp = spotTuto(); return sp && Math.hypot(sp.x - P.x, sp.y - P.y) < 1.6 ? "abtn" : null; } },
  { id: "menu", txt: () => "Hors des villages, ton butin va dans ton sac 🎒. Ouvre le menu ☰ pour voir tes objets, ton équipement et tes quêtes.", ui: "menubtn" },
  { id: "retour", txt: () => "Retourne à Firstia raconter ton combat à Aldric.", cible: () => pnjCible("firstia", "aldric"), ui: () => prochePnj("aldric") ? "abtn" : null },
];
const tutoActif = () => S && S.tuto && !S.tuto.fini && TUTO[S.tuto.e];
const etapeTuto = () => tutoActif() ? TUTO[S.tuto.e].id : null;
function pnjCible(mapId, id) { const p = MAPS[mapId].pnj.find(x => x.id === id); return { map: mapId, x: p.x, y: p.y, pnj: id }; }
function prochePnj(id) { const p = map.pnj.find(x => x.id === id); return p && Math.hypot(p.x - P.x, p.y - P.y) < 2; }
function slimeTuto() { const m = mobs.find(o => o.tuto && o.hp > 0 && o.mort === undefined); return m ? { map: map.id, x: m.x, y: m.y, mob: m } : map.id === "plaines" ? null : { map: "plaines" }; }
function spotTuto() { if (map.id !== "plaines") return { map: "plaines" }; let b = null, bd = 1e9; for (const s of spots) { if (s.kind !== "herbe") continue; const d = Math.hypot(s.x - P.x, s.y - P.y); if (d < bd) { bd = d; b = s; } } return b ? { map: "plaines", x: b.x, y: b.y } : null; }
// Chemin vers une carte : porte du bâtiment, sortie d'un intérieur ou bord de la carte
function versCarte(cible) {
  if (!cible) return null; if (cible.map === map.id) return cible.x !== undefined ? cible : null;
  if (map.interieur) return { x: map.sortieX + .5, y: map.h - 1, porte: true };
  const b = map.portes.find(p => p.to === cible.map); if (b) return { x: b.porte.x + .5, y: b.porte.y + .5, porte: true };
  const I = MAPS[cible.map], dest = I && I.interieur ? I.retour.map : cible.map;
  if (dest === map.id && I.interieur) { const b2 = map.portes.find(p => p.to === cible.map); if (b2) return { x: b2.porte.x + .5, y: b2.porte.y + .5, porte: true }; }
  const ex = map.exits.find(e => e.to === dest); if (!ex) return null;
  const m = (ex.a + ex.b + 1) / 2; return ex.side === "e" ? { x: map.w - .5, y: m } : ex.side === "w" ? { x: .5, y: m } : ex.side === "n" ? { x: m, y: .5 } : { x: m, y: map.h - .5 };
}
function avancerTuto(id) {
  if (etapeTuto() !== id) return false;
  S.tuto.e++; son("pick"); for (let i = 0; i < 10; i++) emettre("eclat", P.x + rnd(-.5, .5), P.y - rnd(0, 1.2), { vy: -rnd(.6, 1.4), vie: .8, c: "#ffd76a" });
  if (S.tuto.e >= TUTO.length) S.tuto.fini = true;
  const suiv = etapeTuto();
  if (suiv === "frapper" && map.id === "plaines") spawnSlimeTuto();
  if (suiv === "cueillir" && map.id === "plaines" && !spots.some(s => s.kind === "herbe" && Math.hypot(s.x - P.x, s.y - P.y) < 8)) spotPres();
  majObjectif(true); sauver(true); return true;
}
function spawnSlimeTuto() {
  if (mobs.some(m => m.tuto)) return; let x = P.x + 3, y = P.y; if (solide(map, Math.floor(x), Math.floor(y))) { x = P.x + 2; y = P.y + 1; }
  const m = { type: "slime", rare: false, x, y, ox: x, oy: y, vx: 0, vy: 0, t: 0, anim: 0, face: 1, alerte: 0, apparition: .6, tuto: true };
  mobs.push(m); initMob(m); m.s.hpMax = m.hp = 40; m.s.atk = 2; m.pat = { ...m.pat, cd: [1.2, 1.8], prep: .9 }; m.ox = x; m.oy = y;
}
function spotPres() { for (let k = 0; k < 40; k++) { const x = Math.floor(P.x + rnd(-4, 4)), y = Math.floor(P.y + rnd(-3, 3)); if (x < 1 || y < 1 || x >= map.w - 1 || y >= map.h - 1 || solide(map, x, y) || map.g[y][x] === T.CHEMIN || Math.hypot(x + .5 - P.x, y + .5 - P.y) < 2) continue; spots.push({ kind: "herbe", x: x + .5, y: y + .5, ph: rnd(0, 6) }); return; } }
// Appelé à chaque image
let tutoDist = 0, tutoT = 0;
function majTuto(dt) {
  const e = etapeTuto(); if (!e) return;
  if (e === "bouger" && P.moving) { tutoDist += 4.2 * dt; if (tutoDist > 3) avancerTuto("bouger"); }
  if ((e === "frapper" || e === "rouler" || e === "achever") && map.id === "plaines" && !mobs.some(m => m.tuto)) spawnSlimeTuto();
  if (e === "rouler") { const m = mobs.find(o => o.tuto && o.etat === "prep"); if (m && !P.tutoAlerte) { P.tutoAlerte = true; ralenti = Math.max(ralenti, 1.4); majObjectif(true); } if (!m && P.tutoAlerte && P.etat !== "roulade") { P.tutoAlerte = false; majObjectif(true); } }
  if (e === "potion") { tutoT += dt; if (tutoT > 14) { tutoT = 0; avancerTuto("potion"); } } else tutoT = 0;
}
// Dialogues spéciaux du didacticiel (début de l'histoire)
function tutoParler(p) {
  const e = etapeTuto(); if (!e) return false;
  if (p.id === "aldric" && (e === "aldric" || e === "bouger")) {
    if (e === "bouger") S.tuto.e = 1;
    seq("👴 Aldric l'Ancien", [`« Ah, te voilà debout, ${S.nom} ! Bienvenue à Firstia. Je suis Aldric, le doyen du village. »`,
      "« Écoute bien. Depuis quelques lunes, la forêt murmure la nuit. Les herbes fanent près de la rivière, et les slimes s'agitent jusqu'à nos portes. Personne ne sait pourquoi. »",
      "« Les anciens parlent du Cœur de l'Éveil, brisé la Nuit sans Lune, il y a cent ans... Moi, je croyais que c'était une légende. Maintenant, je n'en suis plus si sûr. »",
      "« Tu as vu la statue, sur la place ? « Quand la forêt murmure, un héros s'éveille. » ... Hé hé. Et si c'était toi ? »",
      "« Mais un héros sans potion ne va pas bien loin. Va d'abord voir Mila, à l'herboristerie, juste au nord de la place. Dis-lui que je t'envoie. »"], () => avancerTuto("aldric"));
    return true;
  }
  if (p.id === "mila" && e === "mila") {
    seq("🌿 Mila l'Herboriste", ["« Aldric t'envoie ? Alors tiens, prends ces 3 petites potions de soin. C'est offert, pour cette fois ! »",
      "« En combat, bois-les avec le bouton vert 🧪. Ça prend une seconde : choisis bien ton moment ! »",
      "« Les slimes rôdent juste à l'est du village, dans les Plaines de l'Éveil. Et si tu trouves des herbes en chemin, rapporte-les : on fera des affaires. »"], () => { addItem("petite_potion_soin", 3); toast("🧪 +3 Petites potions de soin"); avancerTuto("mila"); });
    return true;
  }
  if (p.id === "aldric" && e === "retour") {
    seq("👴 Aldric l'Ancien", ["« Alors, ce slime ? ... Il ne t'a pas raté, on dirait, mais tu es toujours debout. Tu as la main, petit ! »",
      "« Les slimes ne s'agitent pas sans raison. Quelque chose les réveille, au fond de la forêt... Il faudra un aventurier solide pour découvrir quoi. »",
      "« Entraîne-toi dans les Plaines. Quand tu auras atteint le niveau 5, reviens me voir : je te confierai le premier chapitre de cette histoire. Tu verras une ⭐ au-dessus de ma tête. »",
      "« Et n'oublie pas : le tableau 📜 de la place propose des quêtes, Brom, à la forge, fabriquera tes armes quand tu choisiras ta classe au niveau 10, et Sœur Agathe soigne les blessés à l'hôpital. Va, maintenant ! »"], () => {
        S.or += 30; avancerTuto("retour"); S.tuto.fini = true; majObjectif(true); fanfare("niveau"); son("lvl");
        dire("🎓 Didacticiel terminé !", `Bravo ${S.nom} ! Tu as reçu 🪙 30 or.\n\nTu sais te déplacer, combattre, esquiver, te soigner et ramasser des herbes. La suite de l'histoire commence au niveau 5, avec Aldric.\n\nTu peux revoir l'introduction dans ☰ → ⚙️.`);
      });
    return true;
  }
  return false;
}
// ----- Affichage : objectif en haut de l'écran et flèches
let objAff = "";
function majObjectif(force) {
  const o = $("objectif"), e = tutoActif();
  if (!e || $("hud").classList.contains("hidden")) { if (!o.classList.contains("hidden")) o.classList.add("hidden"); $("tutofleche").classList.add("hidden"); objAff = ""; return; }
  const t = `${S.tuto.e + 1}/${TUTO.length} · ${e.txt()}`;
  if (force || t !== objAff) { objAff = t; $("objtxt").textContent = t; o.classList.remove("hidden"); o.classList.remove("nouveau"); void o.offsetWidth; o.classList.add("nouveau"); }
  // flèche sur un bouton de l'écran
  const ui = typeof e.ui === "function" ? e.ui() : e.ui, f = $("tutofleche");
  if (!ui || uiOuverte) { f.classList.add("hidden"); return; }
  let x, y, bas = false;
  if (ui === "joy") { x = innerWidth * .2; y = innerHeight * .62; f.textContent = "👆"; f.className = "glisse"; }
  else { const el = $(ui); if (!el || el.offsetParent === null && getComputedStyle(el).position !== "fixed") { f.classList.add("hidden"); return; } const r = el.getBoundingClientRect(); if (!r.width) { f.classList.add("hidden"); return; } x = r.left + r.width / 2; y = r.top - 6; if (r.top < 90) { y = r.bottom + 6; bas = true; } f.textContent = bas ? "👆" : "👇"; f.className = bas ? "haut" : ""; }
  f.style.left = x + "px"; f.style.top = y + "px";
}
function dessinerFlecheTuto(camX, camY, time) {
  const e = tutoActif(); if (!e || !e.cible || uiOuverte) return;
  const c = versCarte(e.cible()); if (!c) return;
  const u = TS / 32, x = c.x * TS - camX, y = c.y * TS - camY, b = Math.sin(time * 5) * 5 * u;
  const dans = x > 20 && x < W - 20 && y > 30 && y < H - 20;
  ctx.save();
  if (dans) {
    const hy = y - (c.porte ? 22 : 38) * u + b;
    ctx.fillStyle = "rgba(255,215,106,.25)"; ctx.beginPath(); ctx.ellipse(x, y + 4 * u, 14 * u, 5 * u, 0, 0, 7); ctx.fill();
    ctx.translate(x, hy); ctx.shadowColor = "#ffd76a"; ctx.shadowBlur = 12 * u; ctx.fillStyle = "#ffd76a"; ctx.strokeStyle = "#7a5418"; ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.moveTo(-7 * u, -16 * u); ctx.lineTo(7 * u, -16 * u); ctx.lineTo(7 * u, -6 * u); ctx.lineTo(13 * u, -6 * u); ctx.lineTo(0, 7 * u); ctx.lineTo(-13 * u, -6 * u); ctx.lineTo(-7 * u, -6 * u); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
  } else {
    const a = Math.atan2(y - H / 2, x - W / 2), m = 46 * u, ex = clamp(W / 2 + Math.cos(a) * W, m, W - m), ey = clamp(H / 2 + Math.sin(a) * H, m + 20, H - m), pul = 1 + Math.sin(time * 6) * .08;
    ctx.translate(ex, ey); ctx.rotate(a); ctx.scale(pul, pul); ctx.shadowColor = "#ffd76a"; ctx.shadowBlur = 14 * u; ctx.fillStyle = "#ffd76a"; ctx.strokeStyle = "#7a5418"; ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.moveTo(18 * u, 0); ctx.lineTo(-8 * u, -14 * u); ctx.lineTo(-3 * u, 0); ctx.lineTo(-8 * u, 14 * u); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
  }
  ctx.restore();
}
function passerTuto() { dire("🎓 Didacticiel", "Passer le didacticiel ? Tu pourras toujours relancer l'introduction depuis ☰ → ⚙️.", [["Oui, passer", () => { if (!S.tuto) S.tuto = {}; S.tuto.fini = true; addItem("petite_potion_soin", 3); majObjectif(true); sauver(true); toast("🧪 +3 Petites potions de soin (cadeau de Mila)"); }], ["Non, continuer", null]]); }

// ---------------------------------------------------------------- MAÎTRE ORION (changement de classe)
const prixClasse = () => S.changementsClasse ? S.niv * 50 : 0;
function meilleureArme() {
  let best = null, bs = -1;
  for (const cle of Object.keys(S.inv)) {
    const { id, plus } = decoder(cle), o = O(id);
    if (!o || o.type !== "equipement" || o.slot !== "arme" || verifierEquip(id)) continue;
    const sc = (o.niveau || 1) * 100 + (o.rarete || 1) * 10 + (plus || 0) * 5 + (o.atk || 0) + (o.matk || 0);
    if (sc > bs) { bs = sc; best = cle; }
  }
  return best;
}
function ouvrirChangeClasse(p) {
  const pal = D.config.paliers.classe;
  if (S.niv < pal) return dire(p.nom, `« Ton corps ne suit encore aucune voie, jeune pousse. Atteins le niveau ${pal} et reviens me voir : je t'aiderai à choisir la tienne. »`);
  const prix = S.classe ? prixClasse() : 0;
  let h = `<p>${S.classe ? `Ta voie actuelle : <b>${D.classes[S.classe].nom}</b>.` : "Tu n'as pas encore de classe : ce premier choix est gratuit."}</p>`;
  if (S.classe) h += `<p class="muted">${prix ? `Prix d'un changement : <b>🪙 ${prix}</b> (tu as 🪙 ${S.or}).` : "🎁 Ton premier changement de classe est offert !"} Ton niveau, tes points, tes objets et tes sorts sont conservés. L'équipement réservé à ton ancienne classe retourne dans ton inventaire.</p>`;
  for (const [id, c] of Object.entries(D.classes)) {
    const armes = Object.values(D.armes.types).filter(t => t.classes?.includes(id)).map(t => `${t.emoji} ${t.nom}`).join(", ");
    const act = id === S.classe;
    h += ligne(c.nom + (act ? " · ta classe" : ""), `${c.description}<br>Armes : ${armes}`, act ? `<button class="btn" disabled>✔</button>` : `<button class="btn g" data-ncl="${id}">${S.classe ? "Devenir" : "Choisir"}</button>`);
  }
  ouvrirPanel("🎓 Maître Orion — Gardien des Voies", h);
  bind("button[data-ncl]", d => {
    const c = D.classes[d.ncl];
    dire("🎓 " + c.nom, `${S.classe ? `${D.classes[S.classe].nom} → ${c.nom}` : `Devenir ${c.nom} ?`}\n\n${c.description}\n\n${prix ? `Prix : 🪙 ${prix}` : "Gratuit"}`, [["✨ Oui !", () => { fermerPanel(); changerClasse(d.ncl, prix); }], ["Non", null]]);
  });
}
function changerClasse(id, prix) {
  const c = D.classes[id];
  if (!S.classe) return choisirClasse(id);
  if (S.or < prix) return dire("🎓 Maître Orion", `« Il te manque 🪙 ${prix - S.or} pour emprunter cette voie. Reviens quand ta bourse sera plus lourde. »`);
  const avant = D.classes[S.classe].nom;
  S.or -= prix; S.changementsClasse = (S.changementsClasse || 0) + 1; S.classe = id;
  const ranges = [];
  for (const sl of Object.keys(S.equip)) {
    const e = S.equip[sl]; if (!e || !verifierEquip(e.id)) continue;
    const o = O(e.id); ranges.push(`${o.emoji} ${o.nom}${e.plus ? " +" + e.plus : ""}`); addItem(encoder(e.id, e.plus)); S.equip[sl] = null;
  }
  let bonus = ""; S.armesDepart = S.armesDepart || [];
  if (c.arme_depart && !S.armesDepart.includes(id)) { S.armesDepart.push(id); addItem(encoder(c.arme_depart, 0)); bonus += `\n🎁 Cadeau : ${O(c.arme_depart).emoji} ${O(c.arme_depart).nom}.`; }
  if (!S.equip.arme) { const m = meilleureArme(); if (m) { equiper(m); const o = O(decoder(m).id); bonus += `\n⚔️ Équipé : ${o.emoji} ${o.nom}.`; } else bonus += "\n⚠️ Tu n'as aucune arme de cette classe : Brom, le forgeron, peut t'en forger une."; }
  P.etat = "libre"; P.combo = 0;
  for (let i = 0; i < 26; i++) emettre("eclat", P.x + rnd(-.5, .5), P.y - .4 + rnd(-.6, .4), { vx: rnd(-.6, .6), vy: -rnd(.6, 1.6), vie: rnd(.9, 1.6), c: ["#ffd76a", "#fff3b0", "#b48cff"][i % 3] });
  son("lvl"); fanfare("niveau"); limiterVie(); majHUD(); sauver(true);
  dire("🎓 " + c.nom, `Maître Orion pose deux doigts sur ton front. Une lumière dorée t'enveloppe...\n\n${avant} → ${c.nom} !\n${c.description}${ranges.length ? "\n\n🎒 Rangé dans ton inventaire : " + ranges.join(", ") + "." : ""}${bonus}\n\nAstuce : l'Oracle Elise, juste à côté, peut redistribuer tes points de stats pour ta nouvelle voie.`);
}

// ---------------------------------------------------------------- MENU PAUSE
let pause = false;
const APP = window.Capacitor?.Plugins?.App || null;
const AIDE_COMMANDES = "📱 Sur le téléphone\n• Joystick (glisse à gauche) : bouger\n• ⚔️ : frapper (appuie plusieurs fois = combo), parler, ramasser\n• Garde ⚔️ appuyé (arme lourde, arc) : coup chargé\n• 🌀 : roulade · boutons ronds : compétences\n• 🧪 : objet rapide · ⇄ : changer d'objet\n• ☰ : menu · ⏸ ou bouton retour : pause\n\n⌨️ Sur PC\nZQSD / flèches : bouger · Espace ou J : frapper · Maj ou K : roulade · 1 à 4 : compétences · R : objet · F : changer d'objet · I : menu · Échap ou P : pause";
const fmtTemps = s => { s = Math.floor(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`; };
function ouvrirPause() {
  if (pause || !S || !map || transit || uiOuverte) return;
  pause = true; input.x = input.y = 0; for (const k in keys) keys[k] = false;
  S.x = P.x; S.y = P.y; sauver(true); afficherPause();
}
function afficherPause() {
  const cl = S.classe ? D.classes[S.classe].nom : "Sans classe";
  $("pinfo").innerHTML = `<b>${esc(S.nom)}</b> · ${cl} · Niveau ${S.niv}<br>📍 ${esc(map.nom || "")} · 🪙 ${S.or} · ⏱ ${fmtTemps(S.tempsJeu)} de jeu`;
  const bts = [["menu", "🎒 Inventaire"], ["equip", "⚔️ Équipement"], ["quetes", "📜 Quêtes"],
    ["mus", `🎵 Musique : ${PREFS.musique ? "oui" : "non"}`], ["sfx", `🔊 Bruitages : ${PREFS.sons ? "oui" : "non"}`], ["cmd", "🎮 Commandes"],
    ["opt", "⚙️ Options"], ["save", "💾 Sauvegarder"], ["titre", "🏠 Écran titre"]];
  if (APP) bts.push(["quit", "🚪 Quitter le jeu"]);
  $("pgrid").innerHTML = bts.map(([k, l]) => `<button class="btn${k === "quit" ? " r" : ""}" data-p="${k}">${l}</button>`).join("");
  $("pgrid").querySelectorAll("button").forEach(b => b.onclick = () => actionPause(b.dataset.p));
  $("pause").classList.remove("hidden");
}
function cacherPause() { $("pause").classList.add("hidden"); }
function reprendre() { pause = false; cacherPause(); }
function actionPause(k) {
  if (k === "menu" || k === "equip" || k === "quetes" || k === "opt") { reprendre(); return ouvrirMenu(k === "menu" ? "sac" : k); }
  if (k === "mus") { PREFS.musique = !PREFS.musique; sauverPrefs(); initAudio(); musique(PREFS.musique ? pisteVoulue() : null); return afficherPause(); }
  if (k === "sfx") { PREFS.sons = !PREFS.sons; sauverPrefs(); return afficherPause(); }
  if (k === "save") { sauver(); son("pick"); return; }
  if (k === "cmd") { cacherPause(); return dire("🎮 Commandes", AIDE_COMMANDES, [["◂ Retour", afficherPause]]); }
  if (k === "titre") { cacherPause(); return dire("🏠 Écran titre", "Ta partie est sauvegardée. Revenir à l'écran titre ?", [["Oui", () => { sauver(true); location.reload(); }], ["Non", afficherPause]]); }
  if (k === "quit") { cacherPause(); return dire("🚪 Quitter", "Ta partie est sauvegardée. Quitter le jeu ?", [["Quitter", () => { sauver(true); APP.exitApp(); }], ["Non", afficherPause]]); }
}
function boutonRetour() {
  const vis = id => !$(id).classList.contains("hidden");
  if (vis("intro")) return $("intropas").click();
  if (!S || !map) { if (vis("dlg")) return fermerDlg(); if (vis("panel") && $("pclose").style.display !== "none") return fermerPanel(); return APP && APP.exitApp(); }
  if (vis("dlg")) { if (pause) $("dlgch").lastElementChild?.click(); return; }
  if (pause) return reprendre();
  if (vis("panel")) return fermerPanel();
  ouvrirPause();
}
if (APP) try { APP.addListener("backButton", boutonRetour); } catch (e) { }

// ---------------------------------------------------------------- ÉCRAN TITRE / CRÉATION
function ecranTitre() {
  let sv = charger(); if (sv) $("tcont").classList.remove("hidden");
  $("tcont").onclick = () => { const ancien = !sv.version || sv.version < 3; S = migrer(sv); demarrer(false, ancien); };
  $("tnew").onclick = () => { if (sv) dire("⚠️ Nouvelle partie", "Ta partie actuelle sera remplacée. Continuer ?", [["Oui", creation], ["Non", null]]); else creation(); };
}
function creation() {
  const h = `<p>Ton nom :</p><input class="name" id="nm" maxlength="14" value="Lilian"><p class="muted">Tout le monde commence sans classe, avec un gourdin. Au niveau ${D.config.paliers.classe}, tu choisiras : Guerrier, Mage, Archer, Voleur ou Prêtre.</p><br><button class="btn g" id="go" style="width:100%">⚔️ Commencer l'aventure</button>`;
  ouvrirPanel("✨ Nouveau héros", h); $("pclose").style.display = "none";
  $("go").onclick = () => { const nom = ($("nm").value || "Héros").trim().slice(0, 14) || "Héros"; S = nouvelEtat(nom); const s = st(); S.hp = s.hpMax; S.mp = s.mpMax; $("pclose").style.display = ""; fermerPanel(); demarrer(true); };
}
function demarrer(nouveau, migre) {
  $("title").classList.add("hidden"); $("hud").classList.remove("hidden"); $("abtn").classList.remove("hidden"); initAudio();
  if (S.hp == null) { const s = st(); S.hp = s.hpMax; S.mp = s.mpMax; }
  if (!MAPS[S.map]) { S.map = "firstia"; S.x = 15.5; S.y = 12.6; }
  entrerCarte(S.map, S.x, S.y, true); majHUD(); sauver(true);
  if (!S.tuto) S.tuto = nouveau ? { e: 0 } : { fini: true };
  if (nouveau) { S.vuAction = true; S.vuPause = true; sauver(true); jouerIntro(() => { majObjectif(true); toast("🎯 Suis la flèche dorée !"); }); }
  else if (!S.vuAction && !migre && !S.migre) { S.vuAction = true; sauver(true); seq("⚔️ Nouveau : combats en temps réel", ["Fini le tour par tour ! Les combats se passent maintenant directement sur la carte, comme dans Monster Hunter.", "⚔️ Frappe : chaque appui donne un coup. Enchaîne les appuis pour faire un combo (les points sur le bouton) : le dernier coup ★ est le plus fort. Après lui, une petite pause avant de pouvoir refrapper (le cercle sur le bouton). Chaque arme a son propre combo et sa propre vitesse (voir ☰ → Équipement).", "Avec une arme lourde (grande épée, marteau) ou un arc, garde appuyé pour charger un coup plus fort.", "🌀 Roulade : tu es invincible pendant la roulade. Elle coûte de l'endurance (la barre verte sous tes MP).", "⚠️ Quand une zone rouge apparaît au sol, le monstre prépare une attaque : sors de la zone ou roule au bon moment ! Juste après, il est sans défense : c'est le moment de frapper.", "🧪 Bouton vert : boire une potion ou aiguiser ton arme (🪨), ⇄ pour changer d'objet. Boutons violets : tes compétences (elles coûtent des MP, et chaque coup réussi te rend un peu de MP).", "Les boss ont 3 fois plus de HP qu'avant. Bonne chasse !"]); }
  else if (!S.vuPause && !migre && !S.migre) { S.vuPause = true; sauver(true); seq("🆕 Nouveautés", ["⏸ Menu pause : appuie sur le bouton ⏸ en haut de l'écran, ou sur le bouton retour du téléphone (Échap ou P sur PC). Tout s'arrête, même en plein combat : les monstres t'attendent.", "🎓 Changer de classe : Maître Orion, le Gardien des Voies, t'attend au Sanctuaire de l'Éveil, à Firstia (à côté de l'Oracle Elise). Ton premier changement est offert !"]); }
  if (migre || S.migre) { delete S.migre; sauver(true); seq("🆕 Version 2.0", ["Le jeu a été entièrement refait avec TOUTES les données du bot givbot : monstres, objets, armes (15 par classe), compétences, sorts, 7 villages, 46 habitants, quêtes, histoire en 6 chapitres, forge, marchés du jour, sac d'expédition... et l'événement de Noël !", `Ton niveau ${S.niv} est conservé, et ton or aussi. Tes ${S.pts} points de stats sont à replacer (☰ → Profil). Les objets qui n'existent plus ont été remboursés en or.`, "C'est beaucoup plus dur : les zones demandent un niveau minimum (Rives 12, Bois 22, Cœur 35), le Roi Slime est niveau 50 et ne se réveille qu'après 30 monstres vaincus au Cœur de la Forêt.", S.classe ? `Tu restes ${D.classes[S.classe].nom}. ${S.equip.arme && S.equip.arme.id !== "gourdin_bois" ? `Ton arme est devenue : ${nomObj(S.equip.arme.id)}. ` : ""}La forge de Brom (Firstia) fabrique et fait évoluer les armes de ta classe : chacune a ses propres compétences.` : "Tu choisiras ta classe au niveau 10 (☰ → Profil)."]); }
}

// ---------------------------------------------------------------- ENTRÉES
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2.5); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  const nt = Math.round(clamp(Math.min(W, H) / 10.5, 30, 56)); if (nt !== TS) { TS = nt; for (const k in tileCache) delete tileCache[k]; }
  ctx.imageSmoothingEnabled = true;
}
function setupInput() {
  const joy = $("joy"), knob = joy.firstElementChild; let jid = null, jx = 0, jy = 0;
  cv.addEventListener("pointerdown", e => { if (jid !== null || !S || enCombat || uiOuverte) return; jid = e.pointerId; jx = e.clientX; jy = e.clientY; joy.style.display = "block"; joy.style.left = jx - 60 + "px"; joy.style.top = jy - 60 + "px"; knob.style.transform = ""; cv.setPointerCapture(e.pointerId); if (S) initAudio(); });
  cv.addEventListener("pointermove", e => { if (e.pointerId !== jid) return; let dx = e.clientX - jx, dy = e.clientY - jy; const l = Math.hypot(dx, dy), mx = 50; if (l > mx) { dx = dx / l * mx; dy = dy / l * mx; } knob.style.transform = `translate(${dx}px,${dy}px)`; input.x = dx / mx; input.y = dy / mx; });
  const up = e => { if (e.pointerId !== jid) return; jid = null; input.x = input.y = 0; joy.style.display = "none"; };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  const ab = $("abtn"); ab.addEventListener("pointerdown", e => { e.preventDefault(); try { ab.setPointerCapture(e.pointerId); } catch (er) { } attaquePresse(); });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) ab.addEventListener(ev, () => attaqueRelache());
  $("bRoul").addEventListener("pointerdown", e => { e.preventDefault(); roulade(); });
  $("bObj").addEventListener("pointerdown", e => { e.preventDefault(); utiliserRapide(); });
  $("bObjSw").addEventListener("pointerdown", e => { e.preventDefault(); changerObjet(); });
  $("objpasser").addEventListener("click", () => passerTuto());
  $("pausebtn").onclick = () => { if (!$("panel").classList.contains("hidden")) fermerPanel(); ouvrirPause(); };
  $("preprendre").onclick = reprendre;
  $("menubtn").onclick = () => { if (!enCombat && !uiOuverte) ouvrirMenu(); };
  $("pclose").onclick = fermerPanel;
  addEventListener("keydown", e => {
    if (pause) {
      const dlg = !$("dlg").classList.contains("hidden");
      if (dlg && ["Space", "Enter", "KeyE", "KeyJ"].includes(e.code) && !e.repeat) $("dlgch").firstElementChild?.click();
      else if (!dlg && ["Escape", "KeyP", "Enter"].includes(e.code) && !e.repeat) reprendre();
      e.preventDefault(); return;
    }
    keys[e.code] = true;
    if (e.code === "Space" || e.code === "KeyE" || e.code === "Enter" || e.code === "KeyJ") { if (!$("dlg").classList.contains("hidden")) { if (!e.repeat) $("dlgch").firstElementChild?.click(); } else if (!e.repeat) attaquePresse(); e.preventDefault(); }
    if ((e.code === "KeyK" || e.code === "ShiftLeft" || e.code === "ShiftRight") && !e.repeat) roulade();
    if (/^Digit[1-4]$/.test(e.code) && !e.repeat) competence(+e.code.slice(5) - 1);
    if (e.code === "KeyR" && !e.repeat) utiliserRapide();
    if ((e.code === "KeyF" || e.code === "Tab") && !e.repeat) { changerObjet(); e.preventDefault(); }
    if (e.code === "KeyI" && !e.repeat) { if (!$("panel").classList.contains("hidden")) fermerPanel(); else if (S && !enCombat && !uiOuverte) ouvrirMenu(); }
    if ((e.code === "Escape" || e.code === "KeyP") && !e.repeat) { if (!$("panel").classList.contains("hidden")) { if ($("pclose").style.display !== "none") fermerPanel(); } else if (S && map && !uiOuverte) ouvrirPause(); }
  });
  addEventListener("keyup", e => { keys[e.code] = false; if (["Space", "KeyE", "Enter", "KeyJ"].includes(e.code)) attaqueRelache(); });
  addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
  document.addEventListener("visibilitychange", () => { if (document.hidden && S && !enCombat) { S.x = P.x; S.y = P.y; sauver(true); if (map && !pause && !uiOuverte && !transit) ouvrirPause(); } try { if (AC) document.hidden ? AC.suspend() : AC.resume(); } catch (e) { } });
  setInterval(() => { if (S && map && !enCombat) { S.x = P.x; S.y = P.y; } }, 1000);
}
// autosave position
const _sauver = sauver; sauver = function (sil) { if (S && map && !enCombat) { S.x = P.x; S.y = P.y; } _sauver(sil); };

// ---------------------------------------------------------------- DÉMARRAGE
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
cv = $("cv"); ctx = cv.getContext("2d"); resize(); addEventListener("resize", resize); setupInput();
chargerDonnees().then(() => { defMaps(); ecranTitre(); requestAnimationFrame(boucle); }).catch(e => { $("tnew").textContent = "⚠️ Données introuvables (" + e.message + ")"; console.error(e); });
window.__dbg = { M, PISTES, musique, initAudio, get S() { return S; }, set S(v) { S = v; }, get P() { return P; }, get mobs() { return mobs; }, get map() { return map; }, get parts() { return parts; }, get projs() { return projs; }, get spots() { return spots; }, etapeTuto, avancerTuto, pauseEtat: () => pause, boutonRetour, get D() { return D; }, entrerCarte, MAPS, gainXP, interagir, cible, ouvrirMenu, ouvrirForge, ouvrirTableau, ouvrirMarche, migrer, st, spawnBoss, spawnKrampus, spawnMob, villageIci, sauver, initMob, provoquer, frapperMob, attaquePresse, attaqueRelache, roulade, competence, utiliserRapide, changerObjet, enCombatAction, majBoutons, setInput(x, y) { input.x = x; input.y = y; } };
