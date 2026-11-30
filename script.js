/* script.js — Interface de la calculette : navigation entre les vues,
   saisie manuelle, relevé collé et affichage des résultats.
   Les calculs sont dans calculs.js (objet global « Calculs »). */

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
