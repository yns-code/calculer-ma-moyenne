/* calculs.js — Logique de calcul, sans aucun accès à la page :
   lecture d'une note saisie, statistiques, analyse d'un relevé de notes Pronote.
   Expose l'objet global « Calculs » utilisé par script.js. */

(function (portee) {
  'use strict';

  /* ===== Constantes ===== */

  const NOTE_MAX = 20;
  const BAREME_PAR_DEFAUT = 20;
  const COEFFICIENT_PAR_DEFAUT = 1;
  const SEPARATEUR_SOUS_RUBRIQUE = ' > ';

  // Part de majuscules à partir de laquelle une ligne est un nom de matière
  // (« MATHEMATIQUES », « LLC ANGLAIS », « ED.PHYSIQUE & SPORT. »).
  const SEUIL_MAJUSCULES = 0.75;

  /* ===== Reconnaissance des lignes d'un relevé ===== */

  const REGEX_NOTE_SAISIE = /^\d+(?:\.\d+)?$/;
  const REGEX_NOMBRE = /^\d+(?:[.,]\d+)?$/;
  const REGEX_BAREME = /^\/\s*(\d+(?:[.,]\d+)?)$/;
  const REGEX_COEFFICIENT = /^(?:Coef\.?|Coefficient)\s*(\d+(?:[.,]\d+)?)$/i;
  const REGEX_DATE_OU_DEVOIR = /^(?:\d{2}\/\d{2}\/\d{4}|Noté sur\s+\d+)/i;
  const REGEX_PROFESSEUR = /^(?:M\.|Mme|Mlle)\s+\p{L}/iu;
  const REGEX_DEBUT_DETAIL = /^Détail de mes notes\b/i;

  // Textes de l'interface Pronote qui entourent les notes.
  const LIGNES_PARASITES = new Set([
    'Matières',
    'Devoirs',
    'Total',
    'Lu',
    'Corrigé',
    'Vie scolaire',
    'Aucune absence - Aucun retard',
    'Engagements',
    'Aucun engagement',
  ]);

  // Ces motifs couvrent tous les trimestres et semestres.
  const MOTIFS_PARASITES = [
    /^Mon relevé de notes\b/i,
    /^Détail de mes notes\b/i,
    /^- Barre d'outils/i,
    /^- Filtrer la liste/i,
    /^Activez l'édition/i,
  ];

  /* ===== Notes saisies à la main et statistiques ===== */

  /** Renvoie la note (0 à 20) écrite dans le texte, ou null si elle n'est pas valide. */
  function lireNote(texte) {
    const nettoye = String(texte)
      .trim()
      .replace(/\s*\/\s*20$/, '')
      .replace(',', '.');

    if (!REGEX_NOTE_SAISIE.test(nettoye)) {
      return null;
    }

    const valeur = parseFloat(nettoye);
    return valeur <= NOTE_MAX ? valeur : null;
  }

  function calculerStatistiques(valeurs) {
    const somme = valeurs.reduce((total, valeur) => total + valeur, 0);

    return {
      nombre: valeurs.length,
      moyenne: somme / valeurs.length,
      min: Math.min(...valeurs),
      max: Math.max(...valeurs),
    };
  }

  /* ===== Relevé Pronote : nettoyage du texte collé ===== */

  function lireNombre(texte) {
    return parseFloat(texte.replace(',', '.'));
  }

  function estLigneParasite(ligne) {
    return LIGNES_PARASITES.has(ligne) || MOTIFS_PARASITES.some((motif) => motif.test(ligne));
  }

  // Une tabulation sépare deux cellules d'un tableau : chacune devient une ligne.
  function decouperEnLignes(texte) {
    return texte
      .replace(/[  ]/g, ' ')
      .replace(/[’‘]/g, "'")
      .split(/\r\n|\r|\n|\t/)
      .map((ligne) => ligne.replace(/\s+/g, ' ').trim())
      .filter((ligne) => ligne !== '');
  }

  /* ===== Relevé Pronote : reconnaissance des matières ===== */

  function estLigneDeDetail(ligne) {
    return (
      REGEX_NOMBRE.test(ligne) ||
      REGEX_BAREME.test(ligne) ||
      REGEX_COEFFICIENT.test(ligne) ||
      REGEX_DATE_OU_DEVOIR.test(ligne) ||
      REGEX_PROFESSEUR.test(ligne)
    );
  }

  // Une matière est une ligne « MATIERE > SOUS-RUBRIQUE » ou une ligne
  // presque entièrement en majuscules.
  function estEnTeteMatiere(ligne) {
    if (estLigneDeDetail(ligne)) {
      return false;
    }

    if (ligne.includes(SEPARATEUR_SOUS_RUBRIQUE)) {
      return true;
    }

    const lettres = ligne.match(/\p{L}/gu) ?? [];
    if (lettres.length < 3) {
      return false;
    }

    const majuscules = ligne.match(/\p{Lu}/gu) ?? [];
    return majuscules.length / lettres.length >= SEUIL_MAJUSCULES;
  }

  // Les sous-rubriques comptent pour leur matière parente.
  function obtenirMatiere(matieres, enTete) {
    const nom = enTete.split(SEPARATEUR_SOUS_RUBRIQUE)[0].trim();

    if (!matieres.has(nom)) {
      matieres.set(nom, { nom, notes: [] });
    }
    return matieres.get(nom);
  }

  /* ===== Relevé Pronote : lecture des notes ===== */

  // Une note s'écrit sur une ligne, suivie éventuellement du barème (« /10 »)
  // puis du coefficient (« Coef. 0,25 »), chacun sur sa propre ligne.
  function lireNoteEtSuite(lignes, index) {
    let indexSuivant = index + 1;
    let bareme = BAREME_PAR_DEFAUT;
    let coefficient = COEFFICIENT_PAR_DEFAUT;

    const baremeLu = lignes[indexSuivant]?.match(REGEX_BAREME);
    if (baremeLu) {
      bareme = lireNombre(baremeLu[1]);
      indexSuivant += 1;
    }

    const coefficientLu = lignes[indexSuivant]?.match(REGEX_COEFFICIENT);
    if (coefficientLu) {
      coefficient = lireNombre(coefficientLu[1]);
      indexSuivant += 1;
    }

    return {
      note: { valeur: lireNombre(lignes[index]), bareme, coefficient },
      indexSuivant,
    };
  }

  function extraireNotes(lignes) {
    const matieres = new Map();
    const avertissements = [];
    let notesSansMatiere = 0;
    let matiereCourante = null;
    let index = 0;

    while (index < lignes.length) {
      const ligne = lignes[index];

      if (estEnTeteMatiere(ligne)) {
        matiereCourante = obtenirMatiere(matieres, ligne);
        index += 1;
        continue;
      }

      if (!REGEX_NOMBRE.test(ligne)) {
        index += 1;
        continue;
      }

      const { note, indexSuivant } = lireNoteEtSuite(lignes, index);
      index = indexSuivant;

      if (matiereCourante === null) {
        notesSansMatiere += 1;
      } else if (note.bareme <= 0) {
        avertissements.push({ type: 'bareme-nul', matiere: matiereCourante.nom });
      } else {
        matiereCourante.notes.push(note);
        if (note.valeur > note.bareme) {
          avertissements.push({
            type: 'note-superieure-au-bareme',
            matiere: matiereCourante.nom,
            valeur: note.valeur,
            bareme: note.bareme,
          });
        }
      }
    }

    return { matieres, avertissements, notesSansMatiere };
  }

  /* ===== Relevé Pronote : moyennes ===== */

  // Moyenne pondérée par les coefficients, chaque note étant ramenée sur 20.
  function calculerMoyenneMatiere(notes) {
    let sommePonderee = 0;
    let sommeCoefficients = 0;

    for (const { valeur, bareme, coefficient } of notes) {
      sommePonderee += (valeur / bareme) * NOTE_MAX * coefficient;
      sommeCoefficients += coefficient;
    }

    return sommeCoefficients > 0 ? sommePonderee / sommeCoefficients : null;
  }

  function calculerResultat({ matieres, avertissements, notesSansMatiere }) {
    const resultatsParMatiere = [];

    for (const { nom, notes } of matieres.values()) {
      if (notes.length === 0) {
        continue;
      }

      const moyenne = calculerMoyenneMatiere(notes);
      resultatsParMatiere.push({ nom, nombreNotes: notes.length, moyenne });

      if (moyenne === null) {
        avertissements.push({ type: 'coefficients-nuls', matiere: nom });
      }
    }

    const matieresCalculees = resultatsParMatiere.filter(({ moyenne }) => moyenne !== null);
    const sommeMoyennes = matieresCalculees.reduce((total, { moyenne }) => total + moyenne, 0);

    return {
      matieres: resultatsParMatiere,
      nombreMatieresCalculees: matieresCalculees.length,
      nombreNotes: resultatsParMatiere.reduce((total, { nombreNotes }) => total + nombreNotes, 0),
      // Moyenne des moyennes de matières, sans coefficient de matière.
      moyenneGenerale: matieresCalculees.length > 0 ? sommeMoyennes / matieresCalculees.length : null,
      notesSansMatiere,
      avertissements,
    };
  }

  /* ===== Relevé Pronote : point d'entrée ===== */

  /** Analyse un relevé copié depuis Pronote : moyenne par matière puis moyenne générale (sur 20). */
  function analyserReleve(texte) {
    const lignes = decouperEnLignes(String(texte));

    // Le résumé placé avant « Détail de mes notes » contient des moyennes
    // déjà calculées : les lire comme des notes fausserait le résultat.
    // Si le détail ne contient aucune note, on analyse tout le texte.
    const debutDetail = lignes.findIndex((ligne) => REGEX_DEBUT_DETAIL.test(ligne));
    if (debutDetail >= 0) {
      const apresDetail = lignes.slice(debutDetail + 1).filter((ligne) => !estLigneParasite(ligne));
      const resultatDuDetail = calculerResultat(extraireNotes(apresDetail));
      if (resultatDuDetail.nombreNotes > 0) {
        return resultatDuDetail;
      }
    }

    return calculerResultat(extraireNotes(lignes.filter((ligne) => !estLigneParasite(ligne))));
  }

  portee.Calculs = { lireNote, calculerStatistiques, analyserReleve };
})(globalThis);
