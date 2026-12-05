/* script.js, partie 1 — Logique de calcul, sans aucun accès à la page :
   lecture d'une note saisie, statistiques, analyse d'un relevé de notes Pronote.
   Expose l'objet global « Calculs » utilisé par la partie 2. */

(function (portee) {
  'use strict';

  /* ===== Constantes ===== */

  const NOTE_MAX = 20;
  const BAREME_PAR_DEFAUT = 20;
  const COEFFICIENT_PAR_DEFAUT = 1;
  const SEPARATEUR_SOUS_RUBRIQUE = ' > ';

  // Part de majuscules à partir de laquelle une ligne peut être un nom de matière.
  const SEUIL_MAJUSCULES = 0.75;

  /* ===== Expressions régulières de reconnaissance ===== */

  const REGEX_NOTE_SAISIE = /^\d+(?:\.\d+)?$/;
  // Note seule (« 17,00 ») ou accompagnée de son barème (« 7,00 /10 ») et/ou coef (« 9,50 /10 (x 0,25) »)
  const REGEX_NOTE_LIGNE =
    /^(\d+(?:[.,]\d+)?)(?:\s*\/\s*(\d+(?:[.,]\d+)?))?(?:\s*(?:\(x\s*|Coef\.?\s*|Coefficient\s*)(\d+(?:[.,]\d+)?)\)?)?$/i;
  const REGEX_BAREME = /^\/\s*(\d+(?:[.,]\d+)?)$/;
  const REGEX_COEFFICIENT = /^(?:\(x\s*|Coef\.?\s*|Coefficient\s*)(\d+(?:[.,]\d+)?)\)?$/i;
  const REGEX_DATE_OU_DEVOIR = /^(?:\d{2}\/\d{2}\/\d{4}\b|Noté sur\s+\d+|Ramené sur\s+\d+)/i;
  const REGEX_PROFESSEUR = /^(?:M\.|Mme|Mlle)\s+\p{L}/iu;
  const REGEX_DEBUT_DETAIL = /^Détail de mes notes\b/i;
  const REGEX_DEBUT_RELEVE = /^Mon relevé de notes\b/i;
  // Une tabulation sépare deux cellules. Les autres caractères sont des sauts de
  // ligne, dont certains invisibles que des téléphones peuvent copier.
  const REGEX_SEPARATEUR_LIGNES = /\r\n|[\r\n\t\v\f\u0085\u2028\u2029]/;
  const REGEX_PREFIXE_LISTE = /^(?:[-•*]\s*|\d+\.\s*(?=[A-ZÀ-Ÿ]))/;

  // Sous-catégories internes de Pronote (compétences / domaines) à ne jamais confondre avec des matières
  const SOUS_CATEGORIES_PRONOTE = new Set([
    'apprentissages',
    'compréhension écrite',
    'compréhension orale',
    'expression écrite',
    'expression orale',
    'autres',
    'connaissances',
    'développements',
    'etude de documents',
    'etudes de documents',
    'étude de documents',
    'études de documents',
  ]);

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
    'Aucune',
    'Abs',
    'Disp',
    'N.Not',
    'NE',
  ]);

  const MOTIFS_PARASITES = [
    /^Mon relevé de notes\b/i,
    /^Détail de mes notes\b/i,
    /^Barre d'outils\b/i,
    /^Filtrer la liste\b/i,
    /^Activez l'édition\b/i,
    /^Engagements\s*:/i,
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

  /* ===== Relevé Pronote : nettoyage et normalisation ===== */

  function lireNombre(texte) {
    return parseFloat(String(texte).replace(',', '.'));
  }

  function estLigneParasite(ligne) {
    return LIGNES_PARASITES.has(ligne) || MOTIFS_PARASITES.some((motif) => motif.test(ligne));
  }

  function decouperEnLignes(texte) {
    return texte
      .replace(/[\u00A0\u202F]/g, ' ')
      .replace(/[’‘]/g, "'")
      .split(REGEX_SEPARATEUR_LIGNES)
      .map((ligne) => ligne.replace(/\s+/g, ' ').trim())
      .map((ligne) => ligne.replace(REGEX_PREFIXE_LISTE, '').trim())
      .filter((ligne) => ligne !== '');
  }

  /* ===== Relevé Pronote : reconnaissance des matières ===== */

  function estLigneDeDetail(ligne) {
    return (
      REGEX_NOTE_LIGNE.test(ligne) ||
      REGEX_BAREME.test(ligne) ||
      REGEX_COEFFICIENT.test(ligne) ||
      REGEX_DATE_OU_DEVOIR.test(ligne) ||
      REGEX_PROFESSEUR.test(ligne) ||
      SOUS_CATEGORIES_PRONOTE.has(ligne.toLowerCase())
    );
  }

  function aRatioMajusculesSuffisant(ligne) {
    const lettres = ligne.match(/\p{L}/gu) ?? [];
    if (lettres.length < 3) {
      return false;
    }
    const majuscules = ligne.match(/\p{Lu}/gu) ?? [];
    return majuscules.length / lettres.length >= SEUIL_MAJUSCULES;
  }

  // Une matière est une ligne « MATIERE > SOUS-RUBRIQUE » ou une ligne en majuscules
  // suivie du nom du professeur, ce qui évite qu'un titre de devoir en majuscules
  // crée une fausse matière. Un relevé copié sans aucun professeur se contente
  // des majuscules.
  function estEnTeteMatiere(lignes, index, avecProfesseurs) {
    const ligne = lignes[index];
    if (estLigneDeDetail(ligne)) {
      return false;
    }

    if (ligne.includes(SEPARATEUR_SOUS_RUBRIQUE)) {
      return true;
    }

    if (!aRatioMajusculesSuffisant(ligne)) {
      return false;
    }

    return !avecProfesseurs || REGEX_PROFESSEUR.test(lignes[index + 1] ?? '');
  }

  // Ligne en majuscules sans professeur, et suivie d'autre chose qu'une date ou
  // une note : peut-être une matière non reconnue, à signaler à l'élève.
  function estMatiereDouteuse(lignes, index) {
    const ligne = lignes[index];
    const suivante = lignes[index + 1];

    return (
      !estLigneDeDetail(ligne) &&
      aRatioMajusculesSuffisant(ligne) &&
      suivante !== undefined &&
      !estLigneDeDetail(suivante)
    );
  }

  function normaliserNomMatiere(enTete) {
    return enTete
      .split(SEPARATEUR_SOUS_RUBRIQUE)[0]
      .replace(/\s+/g, ' ')
      .trim();
  }

  function obtenirMatiere(matieres, enTete) {
    const nom = normaliserNomMatiere(enTete);

    if (!matieres.has(nom)) {
      matieres.set(nom, { nom, notes: [] });
    }
    return matieres.get(nom);
  }

  /* ===== Relevé Pronote : lecture des notes ===== */

  function lireNoteEtSuite(lignes, index) {
    const matchNote = lignes[index].match(REGEX_NOTE_LIGNE);
    const valeur = lireNombre(matchNote[1]);
    let bareme = matchNote[2] ? lireNombre(matchNote[2]) : BAREME_PAR_DEFAUT;
    let coefficient = matchNote[3] ? lireNombre(matchNote[3]) : COEFFICIENT_PAR_DEFAUT;
    let aLuCoefficient = Boolean(matchNote[3]);
    let indexSuivant = index + 1;

    // Si le barème n'était pas sur la même ligne, il peut être sur la ligne suivante (« /10 »)
    if (!matchNote[2]) {
      const baremeLu = lignes[indexSuivant]?.match(REGEX_BAREME);
      if (baremeLu) {
        bareme = lireNombre(baremeLu[1]);
        indexSuivant += 1;
      }
    }

    // Lecture du coefficient sur la ou les lignes suivantes (« Coef. 0,25 », « (x 0,25) », « Coefficient 0,25 »)
    while (indexSuivant < lignes.length) {
      const coefficientLu = lignes[indexSuivant]?.match(REGEX_COEFFICIENT);
      if (!coefficientLu) {
        break;
      }
      if (!aLuCoefficient) {
        coefficient = lireNombre(coefficientLu[1]);
        aLuCoefficient = true;
      }
      indexSuivant += 1;
    }

    return {
      note: { valeur, bareme, coefficient },
      indexSuivant,
    };
  }

  function extraireNotes(lignes) {
    const avecProfesseurs = lignes.some((ligne) => REGEX_PROFESSEUR.test(ligne));
    const matieres = new Map();
    const avertissements = [];
    let notesSansMatiere = 0;
    let matiereCourante = null;
    let index = 0;

    while (index < lignes.length) {
      const ligne = lignes[index];

      if (estEnTeteMatiere(lignes, index, avecProfesseurs)) {
        matiereCourante = obtenirMatiere(matieres, ligne);
        index += 1;
        continue;
      }

      if (avecProfesseurs && estMatiereDouteuse(lignes, index)) {
        avertissements.push({ type: 'matiere-douteuse', matiere: ligne });
      }

      if (!REGEX_NOTE_LIGNE.test(ligne)) {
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

  /* ===== Relevé Pronote : relevés collés plusieurs fois ===== */

  // Chaque détail s'arrête au titre du relevé suivant : le résumé de celui-ci
  // contient des moyennes qui seraient sinon lues comme des notes.
  function extraireDetails(lignes) {
    const details = [];
    let detailCourant = null;

    for (const ligne of lignes) {
      if (REGEX_DEBUT_DETAIL.test(ligne)) {
        detailCourant = [];
        details.push(detailCourant);
      } else if (REGEX_DEBUT_RELEVE.test(ligne)) {
        detailCourant = null;
      } else {
        detailCourant?.push(ligne);
      }
    }

    return details;
  }

  // Sans titres pour les séparer, un second relevé se repère au retour de la
  // première matière après d'autres matières. Les sous-rubriques qui se suivent
  // appartiennent à la même matière et ne coupent donc rien.
  function separerRepetitions(lignes) {
    const avecProfesseurs = lignes.some((ligne) => REGEX_PROFESSEUR.test(ligne));
    const debuts = [0];
    let premiereMatiere = null;
    let matierePrecedente = null;

    lignes.forEach((ligne, index) => {
      if (!estEnTeteMatiere(lignes, index, avecProfesseurs)) {
        return;
      }

      const nom = normaliserNomMatiere(ligne);
      premiereMatiere ??= nom;
      if (nom === premiereMatiere && matierePrecedente !== null && matierePrecedente !== nom) {
        debuts.push(index);
      }
      matierePrecedente = nom;
    });

    return debuts.map((debut, rang) => lignes.slice(debut, debuts[rang + 1]));
  }

  /* ===== Relevé Pronote : moyennes ===== */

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
      moyenneGenerale: matieresCalculees.length > 0 ? sommeMoyennes / matieresCalculees.length : null,
      notesSansMatiere,
      avertissements,
    };
  }

  /* ===== Relevé Pronote : point d'entrée ===== */

  // Analyse chaque bloc séparément et garde celui qui a le plus de notes, puis de matières.
  function analyserBlocs(blocs) {
    const resultats = blocs
      .map((bloc) => bloc.filter((ligne) => !estLigneParasite(ligne)))
      .flatMap(separerRepetitions)
      .map((bloc) => calculerResultat(extraireNotes(bloc)))
      .filter((resultat) => resultat.nombreNotes > 0);

    if (resultats.length === 0) {
      return null;
    }

    const meilleur = resultats.reduce((retenu, resultat) => {
      if (resultat.nombreNotes !== retenu.nombreNotes) {
        return resultat.nombreNotes > retenu.nombreNotes ? resultat : retenu;
      }
      return resultat.nombreMatieresCalculees > retenu.nombreMatieresCalculees ? resultat : retenu;
    });
    if (resultats.length > 1) {
      meilleur.avertissements.push({ type: 'releve-en-double' });
    }
    return meilleur;
  }

  /** Analyse un relevé copié depuis Pronote : moyenne par matière puis moyenne générale (sur 20). */
  function analyserReleve(texte) {
    const lignes = decouperEnLignes(String(texte));

    // On lit le détail des notes ; s'il n'en contient aucune, tout le texte.
    return (
      analyserBlocs(extraireDetails(lignes)) ??
      analyserBlocs([lignes]) ??
      calculerResultat(extraireNotes([]))
    );
  }

  portee.Calculs = { lireNote, calculerStatistiques, analyserReleve };
})(globalThis);

/* Partie 2 — Interface de la calculette : navigation entre les vues,
   saisie manuelle, relevé collé et affichage des résultats.
   Les calculs sont dans la partie 1 (objet global « Calculs »). */

(function () {
  'use strict';

  const { lireNote, calculerStatistiques, analyserReleve } = window.Calculs;

  /* ===== Constantes ===== */

  const TITRE_SITE = 'Calculette de moyennes';
  const VUE_PAR_DEFAUT = 'accueil';
  const DUREE_COMPTEUR_MS = 800;
  const CLE_STOCKAGE_THEME = 'calculette-moyennes-theme';

  const EXEMPLE_RELEVE = [
    'Mon relevé de notes Trimestre 1',
    'Détail de mes notes Trimestre 1 Par matière',
    'MATHEMATIQUES',
    'M. MARTIN',
    'Équations',
    '10/10/2025',
    '14,5',
    '/20',
    'Coef. 2',
    'Fractions',
    '21/10/2025',
    '9',
    '/10',
    'Coef. 1',
    'FRANCAIS',
    'Mme DURAND',
    'Dictée',
    '12/10/2025',
    '15',
    '/20',
    'Rédaction',
    '04/11/2025',
    '12',
    '/20',
    'Coef. 0,5',
    'ED.PHYSIQUE & SPORT.',
    'M. LEROY',
    'Course de durée',
    '18/11/2025',
    '16',
    '/20',
  ].join('\n');

  // Cercle tracé au stylo rouge autour de la moyenne (contenu fixe, sans donnée saisie).
  const CERCLE_SVG =
    '<svg class="note-finale__cercle" viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
    '<path class="note-finale__trait" pathLength="1" d="M20 58 C 12 22, 70 6, 128 8 C 186 10, 200 46, 178 74 C 156 98, 62 98, 28 84 C 6 74, 4 52, 22 36 C 34 26, 52 20, 74 16"/>' +
    '</svg>';

  const LIGNE_NOTE_HTML =
    '<span class="note__numero"></span>' +
    '<input class="note__saisie" type="text" inputmode="decimal" autocomplete="off" placeholder="ex. 14,5">' +
    '<span class="note__bareme" aria-hidden="true">/20</span>';

  /* ===== Éléments de la page ===== */

  const vues = {
    accueil: document.getElementById('vue-accueil'),
    manuel: document.getElementById('vue-manuel'),
    tableau: document.getElementById('vue-tableau'),
  };

  const listeNotes = document.getElementById('liste-notes');
  const boutonAjouterNote = document.getElementById('ajouter-note');
  const boutonRetirerNote = document.getElementById('retirer-note');
  const boutonCalculerManuel = document.getElementById('calculer-manuel');
  const erreurManuel = document.getElementById('erreur-manuel');
  const resultatManuel = document.getElementById('resultat-manuel');

  const exempleReleve = document.getElementById('exemple-releve');
  const boutonUtiliserExemple = document.getElementById('utiliser-exemple');
  const zoneReleve = document.getElementById('zone-releve');
  const boutonCalculerReleve = document.getElementById('calculer-releve');
  const erreurReleve = document.getElementById('erreur-releve');
  const resultatReleve = document.getElementById('resultat-releve');
  const boutonTheme = document.getElementById('bouton-theme');

  const preferenceMouvementReduit = window.matchMedia('(prefers-reduced-motion: reduce)');
  const formateurNombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

  /* ===== Outils d'affichage ===== */

  function formaterNombre(nombre) {
    return formateurNombre.format(nombre);
  }

  function accorder(nombre, singulier, pluriel) {
    return `${nombre} ${nombre > 1 ? pluriel : singulier}`;
  }

  function creerElement(balise, classe, texte) {
    const element = document.createElement(balise);
    if (classe) {
      element.className = classe;
    }
    if (texte !== undefined) {
      element.textContent = texte;
    }
    return element;
  }

  function afficherErreur(zone, message) {
    zone.replaceChildren(creerElement('p', 'message-erreur', message));
  }

  function effacerErreur(zone) {
    zone.replaceChildren();
  }

  /* ===== Navigation entre les vues ===== */

  function lireVueDemandee() {
    const nom = window.location.hash.slice(1);
    return Object.hasOwn(vues, nom) ? nom : VUE_PAR_DEFAUT;
  }

  // Au chargement, le focus reste où il est ; après un clic, il suit la vue
  // pour que clavier et lecteurs d'écran arrivent au bon endroit.
  function afficherVue(deplacerFocus) {
    const nomVue = lireVueDemandee();

    for (const [nom, section] of Object.entries(vues)) {
      section.hidden = nom !== nomVue;
    }

    const titre = vues[nomVue].querySelector('h1');
    document.title = nomVue === VUE_PAR_DEFAUT ? TITRE_SITE : `${titre.textContent} — ${TITRE_SITE}`;
    window.scrollTo(0, 0);

    if (deplacerFocus) {
      const cible = nomVue === 'manuel' ? listeNotes.querySelector('input') : titre;
      cible.focus({ preventScroll: true });
    }
  }

  /* ===== Résultat : note entourée au stylo rouge ===== */

  function animerCompteur(element, cible) {
    if (preferenceMouvementReduit.matches) {
      element.textContent = formaterNombre(cible);
      return;
    }

    const debut = performance.now();

    function afficherImage(maintenant) {
      if (!element.isConnected) {
        return;
      }

      const avancement = Math.min(1, Math.max(0, (maintenant - debut) / DUREE_COMPTEUR_MS));
      const adouci = 1 - (1 - avancement) ** 3;
      element.textContent = formaterNombre(cible * adouci);

      if (avancement < 1) {
        requestAnimationFrame(afficherImage);
      }
    }

    afficherImage(debut);
  }

  function creerNoteFinale(moyenne) {
    const note = creerElement('div', 'note-finale');
    note.setAttribute('aria-hidden', 'true');
    note.innerHTML = CERCLE_SVG;
    note.append(
      creerElement('span', 'note-finale__valeur', formaterNombre(moyenne)),
      creerElement('small', 'note-finale__bareme', '/20'),
    );
    return note;
  }

  function creerFaits(...morceaux) {
    const faits = creerElement('p', 'resultat__faits');
    faits.append(...morceaux);
    return faits;
  }

  function creerGras(texte) {
    return creerElement('strong', '', String(texte));
  }

  // La note animée est cachée aux lecteurs d'écran, qui reçoivent la valeur finale.
  function creerResultat(titre, moyenne, faits) {
    const resultat = creerElement('div', 'resultat');
    resultat.dataset.moyenne = moyenne;
    resultat.append(
      creerElement('p', 'resultat__titre', titre),
      creerNoteFinale(moyenne),
      creerElement('p', 'visuellement-cache', `${titre} : ${formaterNombre(moyenne)} sur 20`),
      faits,
    );
    return resultat;
  }

  function afficherResultat(zone, resultat) {
    zone.replaceChildren(resultat);
    animerCompteur(resultat.querySelector('.note-finale__valeur'), Number(resultat.dataset.moyenne));
    resultat.scrollIntoView({
      behavior: preferenceMouvementReduit.matches ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }

  /* ===== Saisie manuelle ===== */

  function listerNotesActives() {
    return listeNotes.querySelectorAll('.note:not(.note--sortie)');
  }

  function renumeroterNotes() {
    const notes = listerNotesActives();

    notes.forEach((note, index) => {
      note.querySelector('.note__numero').textContent = index + 1;
      note.querySelector('.note__saisie').setAttribute('aria-label', `Note ${index + 1} sur 20`);
    });
    boutonRetirerNote.disabled = notes.length <= 1;
  }

  function ajouterNote(deplacerFocus) {
    const note = document.createElement('label');
    note.className = 'note note--entree';
    note.innerHTML = LIGNE_NOTE_HTML;
    listeNotes.append(note);
    renumeroterNotes();

    if (deplacerFocus) {
      note.querySelector('.note__saisie').focus();
    }
  }

  // La note est marquée « sortie » : elle disparaît à la fin de son animation.
  function retirerNote() {
    const notes = listerNotesActives();
    if (notes.length <= 1) {
      return;
    }

    notes[notes.length - 1].classList.add('note--sortie');
    renumeroterNotes();
  }

  function gererFinAnimationNote(evenement) {
    const note = evenement.target.closest('.note');
    if (!note) {
      return;
    }

    if (note.classList.contains('note--sortie')) {
      note.remove();
    } else {
      note.classList.remove('note--entree');
    }
  }

  function gererSaisieNote(evenement) {
    evenement.target.closest('.note').classList.remove('note--invalide');
    effacerErreur(erreurManuel);
  }

  function gererToucheEntree(evenement) {
    if (evenement.key !== 'Enter') {
      return;
    }
    evenement.preventDefault();

    const suivante = evenement.target.closest('.note').nextElementSibling;
    const suivanteEstActive = suivante && !suivante.classList.contains('note--sortie');

    if (suivanteEstActive) {
      suivante.querySelector('.note__saisie').focus();
    } else if (evenement.target.value.trim() !== '') {
      ajouterNote(true);
    }
  }

  // On retire puis remet la classe pour rejouer la secousse à chaque clic.
  function signalerNotesInvalides(notes) {
    for (const note of notes) {
      note.classList.remove('note--invalide');
    }
    void listeNotes.offsetWidth;
    for (const note of notes) {
      note.classList.add('note--invalide');
    }

    const message = notes.length > 1 ? 'Ces notes ne sont pas valides' : 'Cette note n’est pas valide';
    afficherErreur(erreurManuel, `${message}. Une note est un nombre entre 0 et 20, par exemple 14,5.`);
    notes[0].querySelector('.note__saisie').focus();
  }

  function calculerMoyenneManuelle() {
    effacerErreur(erreurManuel);
    resultatManuel.replaceChildren();

    const valeurs = [];
    const notesInvalides = [];

    for (const note of listerNotesActives()) {
      note.classList.remove('note--invalide');
      const saisie = note.querySelector('.note__saisie').value;
      if (saisie.trim() === '') {
        continue;
      }

      const valeur = lireNote(saisie);
      if (valeur === null) {
        notesInvalides.push(note);
      } else {
        valeurs.push(valeur);
      }
    }

    if (notesInvalides.length > 0) {
      signalerNotesInvalides(notesInvalides);
      return;
    }

    if (valeurs.length === 0) {
      afficherErreur(erreurManuel, 'Entre au moins une note pour calculer la moyenne.');
      return;
    }

    const { nombre, moyenne, min, max } = calculerStatistiques(valeurs);
    const faits = creerFaits(
      creerGras(nombre),
      ` ${nombre > 1 ? 'notes' : 'note'} · plus basse `,
      creerGras(formaterNombre(min)),
      ' · plus haute ',
      creerGras(formaterNombre(max)),
    );

    afficherResultat(resultatManuel, creerResultat('Moyenne', moyenne, faits), moyenne);
  }

  /* ===== Relevé collé ===== */

  function decrireAvertissement(avertissement) {
    const { type, matiere, valeur, bareme } = avertissement;

    switch (type) {
      case 'note-superieure-au-bareme':
        return `${matiere} : ${formaterNombre(valeur)} sur ${formaterNombre(bareme)}, note supérieure au barème (comptée telle quelle).`;
      case 'bareme-nul':
        return `${matiere} : une note avec un barème de 0 a été ignorée.`;
      case 'coefficients-nuls':
        return `${matiere} : tous les coefficients valent 0, la matière n’est pas comptée.`;
      case 'matiere-douteuse':
        return `« ${matiere} » n’est pas suivie d’un professeur : elle n’est pas comptée comme une matière. Vérifie les notes de la matière précédente.`;
      case 'releve-en-double':
        return 'Plusieurs relevés ou des matières répétées ont été détectés : seul le bloc contenant le plus de notes est calculé.';
      default:
        return matiere;
    }
  }

  function creerAvertissements(analyse) {
    const phrases = analyse.avertissements.map(decrireAvertissement);

    if (analyse.notesSansMatiere > 0) {
      phrases.push(
        `${accorder(analyse.notesSansMatiere, 'note trouvée', 'notes trouvées')} avant le premier nom de matière : ignorée.`,
      );
    }
    if (phrases.length === 0) {
      return null;
    }

    const liste = creerElement('ul', 'avertissements');
    liste.append(...phrases.map((phrase) => creerElement('li', '', phrase)));
    return liste;
  }

  function creerLigneMatiere({ nom, nombreNotes, moyenne }, rang) {
    const ligne = creerElement('tr');
    ligne.style.setProperty('--rang', rang);

    const celluleNom = creerElement('th', 'tableau-releve__matiere', nom);
    celluleNom.scope = 'row';

    ligne.append(
      celluleNom,
      creerElement('td', 'tableau-releve__nombre', nombreNotes),
      creerElement('td', 'tableau-releve__moyenne', moyenne === null ? '—' : formaterNombre(moyenne)),
    );
    return ligne;
  }

  function creerEnTeteTableau() {
    const ligne = creerElement('tr');

    for (const [texte, classe] of [
      ['Matière', 'tableau-releve__matiere'],
      ['Notes', 'tableau-releve__nombre'],
      ['Moyenne', 'tableau-releve__moyenne'],
    ]) {
      const cellule = creerElement('th', classe, texte);
      cellule.scope = 'col';
      ligne.append(cellule);
    }

    const enTete = creerElement('thead');
    enTete.append(ligne);
    return enTete;
  }

  function creerTableauMatieres(matieres) {
    const corps = creerElement('tbody');
    corps.append(...matieres.map(creerLigneMatiere));

    const tableau = creerElement('table', 'tableau-releve');
    tableau.append(creerElement('caption', 'visuellement-cache', 'Moyenne par matière'), creerEnTeteTableau(), corps);

    // Zone défilante atteignable au clavier quand le tableau dépasse de l'écran.
    const defilement = creerElement('div', 'tableau-defilant');
    defilement.tabIndex = 0;
    defilement.setAttribute('role', 'region');
    defilement.setAttribute('aria-label', 'Moyennes par matière');
    defilement.append(tableau);

    const section = creerElement('section', 'matieres');
    section.append(creerElement('h2', '', 'Moyenne par matière'), defilement);
    return section;
  }

  function calculerMoyenneReleve() {
    effacerErreur(erreurReleve);
    resultatReleve.replaceChildren();

    if (zoneReleve.value.trim() === '') {
      afficherErreur(erreurReleve, 'Colle d’abord ton relevé de notes dans la zone ci-dessus.');
      return;
    }

    const analyse = analyserReleve(zoneReleve.value);
    if (analyse.moyenneGenerale === null) {
      afficherErreur(
        erreurReleve,
        'Aucune note trouvée. Vérifie que tu as copié tout le relevé depuis Pronote, avec les matières, les notes, les barèmes et les coefficients.',
      );
      return;
    }

    const faits = creerFaits(
      creerGras(analyse.nombreMatieresCalculees),
      ` ${analyse.nombreMatieresCalculees > 1 ? 'matières' : 'matière'} · `,
      creerGras(analyse.nombreNotes),
      ` ${analyse.nombreNotes > 1 ? 'notes' : 'note'}`,
    );
    const resultat = creerResultat('Moyenne générale', analyse.moyenneGenerale, faits);
    resultat.append(creerTableauMatieres(analyse.matieres));

    const avertissements = creerAvertissements(analyse);
    if (avertissements) {
      resultat.append(avertissements);
    }

    afficherResultat(resultatReleve, resultat, analyse.moyenneGenerale);
  }

  function utiliserExemple() {
    zoneReleve.value = EXEMPLE_RELEVE;
    effacerErreur(erreurReleve);
    resultatReleve.replaceChildren();
    zoneReleve.focus({ preventScroll: true });
  }

  /* ===== Thème ===== */

  function appliquerTheme(theme, animer) {
    if (animer && !preferenceMouvementReduit.matches) {
      document.documentElement.classList.add('changement-theme');
      window.setTimeout(() => document.documentElement.classList.remove('changement-theme'), 450);
    }

    document.documentElement.dataset.theme = theme;
    const estSombre = theme === 'sombre';
    boutonTheme.setAttribute(
      'aria-label',
      estSombre ? 'Thème actuel : sombre. Passer au thème clair' : 'Thème actuel : clair. Passer au thème sombre',
    );
    boutonTheme.setAttribute('aria-pressed', String(estSombre));
    boutonTheme.querySelector('.bouton-theme__texte').textContent = estSombre ? 'Thème sombre' : 'Thème clair';
  }

  // Le choix est retrouvé à la visite suivante ; sans choix, on suit le réglage du téléphone.
  function lireThemeInitial() {
    try {
      const themeEnregistre = window.localStorage.getItem(CLE_STOCKAGE_THEME);
      if (themeEnregistre === 'clair' || themeEnregistre === 'sombre') {
        return themeEnregistre;
      }
    } catch (erreur) {
      // Stockage bloqué (navigation privée, par exemple) : le thème n'est simplement pas retenu.
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'sombre' : 'clair';
  }

  function memoriserTheme(theme) {
    try {
      window.localStorage.setItem(CLE_STOCKAGE_THEME, theme);
    } catch (erreur) {
      // Même cas que ci-dessus : sans stockage, le choix ne vaut que pour cette visite.
    }
  }

  function basculerTheme() {
    const nouveauTheme = document.documentElement.dataset.theme === 'sombre' ? 'clair' : 'sombre';
    appliquerTheme(nouveauTheme, true);
    memoriserTheme(nouveauTheme);
  }

  /* ===== Initialisation ===== */

  function initialiser() {
    appliquerTheme(lireThemeInitial(), false);
    exempleReleve.textContent = EXEMPLE_RELEVE;
    ajouterNote(false);

    listeNotes.addEventListener('input', gererSaisieNote);
    listeNotes.addEventListener('keydown', gererToucheEntree);
    listeNotes.addEventListener('animationend', gererFinAnimationNote);
    boutonAjouterNote.addEventListener('click', () => ajouterNote(true));
    boutonRetirerNote.addEventListener('click', retirerNote);
    boutonCalculerManuel.addEventListener('click', calculerMoyenneManuelle);

    boutonUtiliserExemple.addEventListener('click', utiliserExemple);
    zoneReleve.addEventListener('input', () => effacerErreur(erreurReleve));
    boutonCalculerReleve.addEventListener('click', calculerMoyenneReleve);
    boutonTheme.addEventListener('click', basculerTheme);

    window.addEventListener('hashchange', () => afficherVue(true));
    afficherVue(false);
  }

  initialiser();
})();
