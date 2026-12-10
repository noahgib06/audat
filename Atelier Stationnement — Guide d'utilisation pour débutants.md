# Atelier Stationnement — Guide d'utilisation pour débutants

Dec 9, 2026 · @Sami

## À quoi sert Atelier Stationnement

Atelier Stationnement mesure comment les places de stationnement d'un quartier sont occupées au fil de la journée, et combien de temps chaque véhicule y reste. Il applique la méthode d'enquête « occupation–rotation » du guide CERTU, la référence française pour ce type d'étude.

Le principe est simple. Un enquêteur parcourt toujours le même itinéraire, plusieurs fois dans la journée. À chaque place, il note si elle est libre ou occupée et décrit brièvement le véhicule.

En comparant deux passages, l'outil sait si c'est le même véhicule ou un autre. Il en déduit la durée de stationnement de chacun, puis tous les indicateurs de l'étude.

Sans l'outil, ce travail se fait sur des fiches papier qu'il faut ensuite ressaisir dans un tableur. Ici, l'enquêteur saisit directement sur son téléphone, même sans réseau, et les résultats se calculent automatiquement.

### Ce que vous obtenez à la fin

- **La grille de rotation** : pour chaque place, ce que l'enquêteur a vu à chaque passage.
- **Les durées de stationnement**, regroupées par classes de durée.
- **Les ratios CERTU** : taux d'occupation, rotation, durée moyenne, respect de la réglementation.
- **Des cartes et des diagnostics** : voitures-ventouses, profils d'usagers, simulation d'une nouvelle réglementation, comparaison avant / après.
- **Des livrables** : rapport imprimable au format A4, fichiers pour tableur et pour logiciel de cartographie (QGIS), fiche de conformité RGPD.

### Qui s'en sert

Un chargé d'études prépare l'enquête et analyse les résultats. Un géomaticien dessine les places sur la carte, des enquêteurs relèvent sur le terrain et les élus consultent les résultats. La section « Les rôles : qui peut faire quoi » détaille les droits de chacun.

### Comment lire ce guide

- Les sections suivent l'ordre d'une enquête : préparer, relever, analyser, restituer.
- La section « Installer et démarrer » s'adresse au service informatique ; toutes les autres s'adressent aux utilisateurs.
- Les noms d'écrans, d'onglets et de boutons sont écrits **en gras**, exactement comme à l'écran.
- Pour découvrir l'outil sans risque, commencez par « Le mode démonstration » : il crée en un clic une enquête complète avec des données simulées.

## Les mots à connaître

Ces mots reviennent partout dans l'outil. Les deux tableaux ci-dessous les définissent, d'abord pour la préparation et le terrain, puis pour les résultats.

### Préparation et terrain

| Mot | Ce qu'il veut dire |
| --- | --- |
| Campagne | Une enquête complète sur un quartier, à une date donnée. Places, circuits, relevés et résultats sont tous rangés dans une campagne. |
| Périmètre | La zone étudiée, dessinée sur la carte. Sa surface en hectares sert à calculer la densité de places. |
| Place | Un emplacement pour un véhicule, dessiné sur la carte. Son code commence par P (P01, P02…). |
| Section | Un bout de trottoir où l'on se gare sans marquage au sol. Sa capacité vaut sa longueur divisée par 5 m, et vous pouvez la corriger. Son code commence par S. |
| Capacité | Le nombre de véhicules qu'une place ou une section peut accueillir. Une place vaut 1. |
| Réglementation | La règle de la place : gratuit, zone bleue, payant rotatif, livraison, PMR, interdit… Elles se rangent en quatre familles : gratuit / disque, payant, réservé, interdit. |
| Tronçon | Un côté de rue entre deux carrefours. Son code commence par T. Les résultats sont aussi calculés par tronçon. |
| Secteur | Un groupe de tronçons, par exemple « Hypercentre », pour comparer des quartiers entre eux. |
| Circuit | L'itinéraire d'un enquêteur : une liste de places dans l'ordre de passage, à pied ou à vélo. Son code est une lettre (A, B…). |
| Passage | Un tour complet du circuit à une heure prévue, par exemple « Passage 03 - 09:00 ». Une enquête compte plusieurs passages dans la journée. |
| Pas | L'écart entre deux passages, par exemple 60 minutes. C'est l'unité de mesure des durées. |
| Jalon horaire | Un point d'attente du circuit : s'il est en avance, l'enquêteur y attend l'heure prévue, pour garder les mêmes horaires à chaque passage. |
| Observation | Ce que l'enquêteur saisit pour une place à un passage : son état et la description du véhicule. |
| Hors case | Un véhicule garé hors d'une place autorisée : trottoir, double file, passage piéton… Il se saisit à part. |
| Neutralisée | Une place indisponible ce jour-là (travaux, benne, terrasse, déménagement). Elle est retirée de la capacité. |
| Exempté | Un véhicule de police, de médecin ou GIG-GIC. Il est retiré de la capacité. |
| Arrêt / manœuvre | Un véhicule qui ne stationne pas vraiment : conducteur au volant, dépose-minute, manœuvre. Il n'est pas compté. |
| Empreinte visuelle | La description du véhicule : catégorie (citadine, SUV…), couleur et, au besoin, modèle approché. Elle sert à le reconnaître d'un passage à l'autre. |
| Fragment de plaque | Les 3 à 4 premiers caractères de la plaque, selon la règle choisie. La plaque complète n'est jamais enregistrée. |
| Signe « = » | « Même véhicule qu'au passage précédent ». C'est la saisie la plus rapide quand rien n'a changé. |
| Illisible | Le véhicule est là mais impossible à identifier, par exemple plaque masquée. |

### Résultats

| Mot | Ce qu'il veut dire |
| --- | --- |
| Grille de rotation | Le tableau central de l'étude : une ligne par place, une colonne par passage, et dans chaque case ce qui a été vu. |
| Taux d'occupation | Véhicules garés divisés par la capacité. 100 % veut dire que tout est plein. |
| Occupation de pointe | Le taux d'occupation le plus élevé de la journée, avec son heure. |
| Taux de vacance | La part des places libres : 100 % moins le taux d'occupation. |
| Taux de congestion | Véhicules sur places et hors case, divisés par la capacité. Au-dessus de 1, le stationnement illicite compense le manque de places. |
| Rotation | Le nombre de véhicules différents garés sur une place dans la journée, en moyenne, calculé de 9 h à 19 h quand les passages couvrent cette plage. |
| Durée de stationnement | Combien de temps un véhicule est resté : le nombre de passages où il a été vu, multiplié par le pas. |
| Classes de durée | Les durées regroupées : très courtes (moins d'1 h), courtes (1 à 2 h), moyennes (2 à 4 h), longues (4 à 8 h), très longues (plus de 8 h). |
| Ventouse | Un véhicule présent du premier au dernier passage, qui n'a pas bougé de la journée. |
| Sortie, entrée | Un véhicule présent au premier passage puis parti (sortie), ou arrivé dans la journée et encore là au dernier passage (entrée). |
| Résident | Un véhicule vu au premier ou au dernier passage, ou lors d'un passage de nuit. |
| Places × heures | Le volume total de stationnement : chaque véhicule garé compte pour la durée d'un pas. |
| Densité de places | Les places autorisées divisées par la surface du périmètre. Le repère CERTU est de 20 à 50 places par hectare. |
| Indices de respect | Les lettres a à q du relevé occupation–respect du CERTU : place payante vide, en règle, dépassement, non payé, avec ou sans procès-verbal (PV)… |

Les seuils qui permettent de juger ces résultats sont détaillés dans « Étape 6 : durées, ratios et cartes ».

## Les rôles : qui peut faire quoi

Chaque personne a l'un des cinq rôles ci-dessous. Le rôle décide des boutons actifs à l'écran, et le serveur applique les mêmes règles à chaque enregistrement.

| Rôle | Pour qui | En résumé |
| --- | --- | --- |
| Administrateur | Le responsable de la plateforme | Tous les droits, plus la gestion des comptes et des organisations. |
| Chargé d'études | Le chef de projet de l'enquête | Campagnes, analyses, corrections, validation et verrouillage. |
| Géomaticien | La personne qui prépare la carte | Inventaire des places, tronçons, secteurs, circuits, imports et exports. |
| Enquêteur | La personne sur le terrain | Saisie sur son circuit uniquement, à partir d'un QR code. Pas besoin de compte. |
| Élu (lecture seule) | Les décideurs | Tableaux de bord et rapport, sans aucun fragment de plaque. |

### Le détail des droits

Ce tableau reprend la matrice affichée dans **Administration**, onglet **Accès et rôles**.

| Ce que l'on peut faire | Administrateur | Chargé d'études | Géomaticien | Enquêteur | Élu |
| --- | --- | --- | --- | --- | --- |
| Modifier la campagne : paramètres, périmètre, calendrier | Oui | Oui | Oui | Non | Non |
| Modifier l'inventaire des places et sections | Oui | Oui | Oui | Non | Non |
| Modifier les tronçons et les secteurs | Oui | Oui | Oui | Non | Non |
| Modifier les circuits et générer les QR codes | Oui | Oui | Oui | Non | Non |
| Saisir les observations, démarrer et terminer les passages | Oui | Oui | Non | Oui | Non |
| Saisir les feuilles papier | Oui | Oui | Non | Oui | Non |
| Arbitrer les rapprochements de véhicules | Oui | Oui | Non | Non | Non |
| Saisir les autres enquêtes CERTU | Oui | Oui | Non | Temps de recherche et cordon | Non |
| Consulter tableaux de bord, simulateurs et rapport | Oui | Oui | Oui | Oui | Oui |
| Voir les fragments de plaque | Oui | Oui | Oui | Oui | Non |
| Données visibles | Toutes les organisations | Son organisation | Son organisation | Son circuit | Son organisation |
| Verrouiller et certifier une campagne | Oui | Oui | Non | Non | Non |
| Gérer les comptes et les organisations | Oui | Non | Non | Non | Non |

### Deux façons de fonctionner

- **Mode atelier** (par défaut) : personne ne se connecte. Le rôle se choisit dans la liste **Rôle** en haut à droite de l'écran. Ce mode convient à une démonstration ou à une formation, jamais à une vraie enquête.
- **Mode comptes** : chaque personne se connecte avec un identifiant et un code PIN de 4 à 8 chiffres, et ne voit que les campagnes de son organisation. Le service informatique active ce mode au démarrage du serveur (voir la section suivante).

En mode comptes, on se connecte ainsi :

1. Cliquez sur **Administration** en haut à droite.
2. Dans la carte **Session**, saisissez votre **Identifiant** et votre **Code PIN**.
3. Cliquez sur **Se connecter**. Votre nom et votre rôle s'affichent alors en haut de l'écran.

Sur un poste partagé, cliquez sur **Se déconnecter** puis sur **Effacer les données de cet appareil** en fin de journée. Ce second bouton reste grisé tant que des modifications n'ont pas été envoyées au serveur, pour ne rien perdre.

La création des comptes est expliquée dans la section « Administration ».

## Installer et démarrer (service informatique)

L'outil s'installe sur un seul poste ou serveur du réseau local. Ce poste sert l'application aux ordinateurs et aux téléphones, et garde toutes les données dans une base SQLite.

### Ce qu'il faut

- Un poste Windows, macOS ou Linux avec **Node.js 22.13 ou plus récent**.
- Un réseau Wi-Fi commun au poste et aux téléphones des enquêteurs, pour la synchronisation en direct. Sans réseau, les téléphones gardent leurs relevés et les envoient plus tard.
- Un navigateur récent sur chaque ordinateur et chaque téléphone.
- Un accès à Internet pour les fonds de carte (IGN Géoplateforme, OpenStreetMap) et la recherche de commune (api-adresse.data.gouv.fr). Les fonds de carte peuvent être préchargés avant une sortie sans réseau.
- Les ports **8787** (HTTP) et **8443** (HTTPS) ouverts dans le pare-feu du poste, pour que les téléphones le joignent.

### Installer

1. Copiez le dossier du projet sur le poste.
2. Ouvrez un terminal dans ce dossier.
3. Tapez `npm install` pour télécharger les composants nécessaires (Internet requis une seule fois).
4. Tapez `npm run build` pour préparer l'application.

### Démarrer et arrêter

1. Tapez `npm start`.
2. Le terminal affiche deux types d'adresses : `http://localhost:8787` pour le poste lui-même, et une ligne « Téléphones (même Wi-Fi) » par adresse réseau, de la forme `https://192.168.1.20:8443`.
3. Sur le poste, ouvrez `http://localhost:8787` dans le navigateur. Sur les autres ordinateurs et les téléphones, ouvrez l'adresse en `https://`.
4. Pour arrêter le serveur, revenez dans le terminal et appuyez sur **Ctrl + C**.

La page d'accueil rappelle ces adresses dans la carte **Serveur de synchronisation**, avec l'état des comptes et de la reconnaissance visuelle.

### Activer les comptes

Par défaut, le serveur démarre en **mode atelier**, sans connexion. Pour une vraie enquête, démarrez-le avec les comptes activés :

- Linux ou macOS : `AUTH=on ADMIN_PIN=123456 npm start`
- Windows (PowerShell) : `$env:AUTH="on"; $env:ADMIN_PIN="123456"; npm start`

Au premier démarrage, un compte `admin` est créé avec ce code PIN. Sans `ADMIN_PIN`, un code au hasard est créé et affiché une seule fois dans le terminal : notez-le.

`AUTH=on` doit être donné à **chaque** démarrage. Sinon, le serveur repart en mode atelier. Le plus sûr est de placer la commande dans un script ou un service système.

### Le certificat des téléphones

Le GPS et l'appareil photo d'un téléphone ne fonctionnent qu'en HTTPS. Le serveur crée donc son propre certificat de sécurité, dans `data/tls/`.

1. Sur chaque téléphone, ouvrez une première fois l'adresse en `https://`.
2. Le navigateur affiche un avertissement de sécurité, car le certificat n'est pas émis par une autorité connue.
3. Choisissez de continuer vers le site (le libellé varie selon le navigateur, souvent sous « Paramètres avancés »).

Cette manipulation ne se fait qu'une fois par téléphone. Si le poste a plusieurs adresses (Wi-Fi et câble), utilisez celle du réseau des téléphones.

### Données et sauvegarde

- La base est le fichier `data/atelier.db`. Les certificats sont dans `data/tls/`.
- Pour sauvegarder, arrêtez le serveur puis copiez tout le dossier `data/`.
- Chaque navigateur garde aussi une copie locale des campagnes ouvertes. Les modifications pas encore envoyées au serveur restent sur l'appareil jusqu'au retour du réseau.

### Réglages avancés

Ces réglages se donnent devant `npm start`, comme `AUTH=on`.

| Variable | Valeur par défaut | Effet |
| --- | --- | --- |
| `PORT` | 8787 | Port HTTP |
| `HTTPS_PORT` | 8443 | Port HTTPS |
| `HTTPS` | activé | `off` pour couper le HTTPS (le GPS et la photo ne marcheront plus sur les téléphones) |
| `DATA_DIR` | `data/` | Dossier de la base et des certificats |
| `AUTH` | `off` | `on` pour exiger des comptes |
| `ADMIN_PIN` | au hasard | Code PIN du premier compte `admin` |
| `VISION` | aucune | `on` pour activer la reconnaissance visuelle par Claude après `ant auth login`, `off` pour la couper |
| `ANTHROPIC_API_KEY` | aucune | Clé d'API Anthropic, autre moyen d'activer la reconnaissance visuelle |
| `GEMINI_API_KEY` | aucune | Clé Google AI Studio : active la reconnaissance visuelle par Gemini, prioritaire sur Claude |
| `GEMINI_MODEL` | `gemini-4-hydrogen` | Modèle Gemini utilisé |
| `GEMINI_FALLBACK_MODELS` | `gemini-flash-lite-latest,gemini-3.5-flash` | Modèles de secours, séparés par des virgules, essayés quand le modèle Gemini est saturé ou indisponible ; vide pour n'en garder aucun |

### La reconnaissance visuelle (optionnelle)

Deux fonctions s'appuient sur un modèle d'IA appelé par le serveur : Gemini, de Google, ou Claude, d'Anthropic. La première décrit un véhicule à partir d'une petite photo floutée par le téléphone. La seconde détecte les places sur la vue aérienne de l'IGN.

Pour les activer, choisissez l'un des deux services :

- **Gemini (Google)** : créez une clé d'API sur Google AI Studio, puis démarrez avec `GEMINI_API_KEY=<votre clé> npm start`. Le modèle par défaut est `gemini-4-hydrogen` ; la variable `GEMINI_MODEL` en choisit un autre. Si ce modèle est saturé chez Google, à court de quota ou trop lent, le serveur essaie de lui-même les modèles de secours `gemini-flash-lite-latest` (rapide), puis `gemini-3.5-flash` (plus lent, mais plus disponible), et réessaie après de courtes pauses. Une photo attend ainsi 20 secondes au plus, une détection de places 2 minutes. La variable `GEMINI_FALLBACK_MODELS` choisit d'autres modèles de secours, séparés par des virgules ; vide, elle les supprime.
- **Claude (Anthropic)** : connectez le serveur à la Claude Console avec `ant auth login`, puis démarrez avec `VISION=on npm start`. Une clé `ANTHROPIC_API_KEY` fonctionne aussi, et convient mieux à un serveur : `ant auth login` est prévu pour un poste de développement.

Si les deux services sont configurés, Gemini est utilisé. La carte **Serveur de synchronisation** de l'accueil indique le service actif, par exemple « disponible (Gemini, Google) ». Sans ces réglages, les boutons concernés sont grisés et tout le reste fonctionne.

Avant la mise en service, vérifiez quatre points :

- **Le coût** : chaque service facture l'usage au compte dont la clé est utilisée. L'entreprise doit donc créer son propre compte.
- **L'offre gratuite de Gemini** : elle convient aux essais, mais ses quotas sont bas : 20 requêtes par jour pour `gemini-4-hydrogen`. Pour un outil mis à disposition d'utilisateurs de l'Espace économique européen (dont la France), de Suisse ou du Royaume-Uni, les conditions de Google imposent l'offre payante. Activez donc la facturation sur le projet Google.
- **Les données** : pour les utilisateurs européens, les conditions de Google excluent l'usage des images et des réponses pour améliorer ses produits, même en offre gratuite. Le serveur demande en plus à Google de ne pas garder les échanges. Avec Claude, demandez à Anthropic la non-conservation des données (ZDR).
- **L'outil `ant` sous Linux** : `dnf install ant` et `apt install ant` installent Apache Ant, un outil Java sans rapport. L'outil d'Anthropic se télécharge sur la page GitHub `anthropics/anthropic-cli`.

Les développeurs disposent aussi de `npm run dev` (rechargement automatique) et de `npm test` (tests automatiques).

## Premiers pas dans l'interface

L'écran a trois zones : la barre du haut, toujours visible ; la page d'accueil, qui liste les campagnes ; et, dans une campagne, un menu à gauche qui suit les étapes de l'enquête.

### La barre du haut

- **Atelier Stationnement**, à gauche : un clic ramène à la page d'accueil.
- **L'indicateur de synchronisation** : il dit si vos modifications sont bien arrivées sur le serveur (tableau ci-dessous). Survolez-le pour voir l'heure de la dernière synchronisation.
- **La liste Rôle** en mode atelier, ou votre nom et votre rôle en mode comptes.
- **Administration** : comptes, organisations et observatoire pluriannuel.

| L'indicateur affiche | Ce que cela veut dire |
| --- | --- |
| Synchronisé | Tout est enregistré sur le serveur. |
| 3 en attente | Trois modifications attendent d'être envoyées. Elles partiront seules dès que possible. |
| Hors ligne | L'appareil n'a plus de réseau. Vous pouvez continuer : rien n'est perdu. |
| Local (serveur absent) | Aucun serveur n'est joignable. Les données restent sur cet appareil seulement. |

### La page d'accueil

En haut à droite, quatre boutons :

- **Charger le scénario Démo Jury**, **Journée type 06 h–20 h (données simulées)** et **Avant / après une réforme (T0 + T1, simulés)** créent des campagnes d'exemple (voir « Le mode démonstration »).
- **+ Nouvelle campagne** démarre une vraie enquête (voir « Étape 1 »).

La liste **Campagnes sur cet appareil** montre une carte par campagne. Chaque carte indique le nom, l'état, l'identifiant d'étude, la commune, les dates, et le nombre de places, de circuits et d'observations.

L'état d'une campagne vaut **Brouillon**, **Préparation**, **Terrain en cours** ou **Clôturée**. Une campagne verrouillée affiche **Validée** avec un cadenas.

Trois boutons figurent sur chaque carte :

- **Ouvrir** : entre dans la campagne, sur la grille de rotation.
- **Inventaire** : va directement au dessin des places.
- **Supprimer** : supprime la campagne, après confirmation. Attention : les autres appareils la verront aussi supprimée après synchronisation.

En bas de la page, deux cartes :

- **Rejoindre un circuit (enquêteur)** : collez le lien reçu d'un chargé d'études, puis cliquez sur **Ouvrir**. C'est l'alternative au QR code.
- **Serveur de synchronisation** : les adresses à ouvrir depuis un téléphone, l'état des comptes et celui de la reconnaissance visuelle.

### Le menu d'une campagne

Une fois la campagne ouverte, un menu apparaît à gauche. Son en-tête rappelle le nom de la campagne, son identifiant et son état. Les écrans y sont rangés dans l'ordre du travail.

| Groupe | Écrans | À quoi ils servent |
| --- | --- | --- |
| Préparer | Campagne, Inventaire des places, Tronçons & circuits | Paramétrer l'enquête, dessiner les places, organiser les tournées |
| Relever | Supervision terrain | Suivre les enquêteurs en direct |
| Analyser | Grille de rotation ; Durées, ratios, carte ; Diagnostics ; Autres enquêtes CERTU | Lire, contrôler et corriger les résultats |
| Restituer | Exports & rapport, Démo jury | Produire les livrables et présenter l'outil |
| Terrain | Un lien « Circuit A — saisie mobile » par circuit | Ouvrir la saisie d'un circuit sur cet appareil |

### Installer l'application sur l'appareil

L'outil peut s'installer comme une application, sur un téléphone comme sur un ordinateur. Il s'ouvre alors depuis une icône et fonctionne sans réseau.

1. Ouvrez l'adresse de l'outil dans le navigateur.
2. Dans le menu du navigateur, choisissez **Installer l'application** ou **Ajouter à l'écran d'accueil** (le libellé varie selon le navigateur ; sur iPhone, passez par le bouton de partage).
3. Une icône **Stationnement** apparaît sur l'écran d'accueil.

## Le déroulé d'une enquête en un coup d'œil

Une enquête se déroule en trois temps et passe entre quatre rôles. L'administrateur ouvre la plateforme, le chargé d'études pilote, le géomaticien prépare la carte et les enquêteurs relèvent sur le terrain.

&#91;embedded content: déroulé d'une enquête · 4 rôles, 3 temps, 8 étapes\]

Les numéros 1 à 7 renvoient aux étapes du même numéro dans ce guide ; l'étape 0 correspond à la section « Installer et démarrer ». Pendant le relevé, le chargé d'études suit les saisies en direct depuis la supervision ; à la fin, les élus reçoivent le rapport.

## Étape 1 : créer et paramétrer une campagne

Une campagne se crée en une minute depuis l'accueil, puis se règle sur l'écran **Campagne**. Prévoyez une demi-heure pour remplir toutes les cartes avec le commanditaire.

### Créer la campagne

1. Sur l'accueil, cliquez sur **+ Nouvelle campagne**.
2. Dans **Nom de l'étude**, tapez un nom parlant, par exemple « Centre-ville — état initial ».
3. Dans **Commune**, tapez le nom de la commune puis cliquez sur **Rechercher**.
4. Cliquez sur la bonne commune dans la liste proposée. Son code INSEE est repris automatiquement.
5. Cliquez sur **Créer**. L'écran **Paramètres de la campagne** s'ouvre.

La recherche de commune a besoin d'Internet. Hors connexion, créez la campagne sans commune et saisissez le code INSEE ensuite.

L'outil donne à la campagne un **identifiant d'étude** du type « 83137-2026-A1B2 » : code INSEE, année, puis quatre caractères. Il apparaît sous le titre de l'écran et dans tous les exports.

### Comment se remplissent les champs

- Un champ texte est enregistré quand vous en sortez, ou quand vous appuyez sur **Entrée**. Il n'y a pas de bouton « Enregistrer ».
- Seule la carte **Passages** demande une validation, avec le bouton **Appliquer**.
- Si les champs sont grisés, votre rôle ne permet pas de les modifier, ou la campagne est verrouillée.

### Carte « Identité de l'étude »

| Champ | Ce qu'il faut saisir |
| --- | --- |
| Nom de l'étude | Le nom affiché partout dans l'outil et dans le rapport. |
| Commune, Code INSEE | La commune étudiée. Le code INSEE sert à comparer les campagnes d'une même commune dans le temps. |
| Maîtrise d'ouvrage | La collectivité qui commande l'étude. |
| Opérateur (bureau d'études, service) | Qui réalise l'enquête. |
| Contact affiché aux riverains | Le service à joindre (nom, téléphone). Il figure sur la notice d'information que l'enquêteur peut montrer. |
| Début de l'enquête, Fin de l'enquête | Les jours du relevé. |
| Statut | Brouillon, Préparation, Terrain en cours ou Clôturée. À tenir à jour pour savoir où en est l'étude. |
| Zone de vacances scolaires | La zone A, B, C ou Corse de la commune, pour contrôler les dates. |
| Conservation des observations | La durée de conservation des relevés bruts, par exemple « supprimées 6 mois après le rendu ». Elle figure dans la fiche RGPD. |

Sous ces champs, l'outil vérifie vos dates. Un message vert confirme un jour ouvré hors vacances et jours fériés. Un message orange signale un samedi, un dimanche, un jour férié ou des vacances scolaires, car ces jours faussent les résultats.

### Carte « Périmètre d'étude »

Le périmètre est la zone étudiée. Sa surface s'affiche en hectares à droite du titre.

1. Cliquez sur **Dessiner**.
2. Cliquez sur la carte à chaque angle de la zone, dans l'ordre.
3. Cliquez sur **Terminer**. Le bouton indique le nombre de points posés.

Vous pouvez aussi cliquer sur **Importer GeoJSON / Shapefile zippé** si le périmètre existe déjà dans un logiciel de cartographie.

Deux réglages complètent cette carte :

- **Couronne tampon (avant/après)** : une bande autour du périmètre, 250 m par défaut. Elle sert à repérer les reports de stationnement vers les rues voisines après une réforme.
- **Utiliser cette vue comme vue par défaut** : la carte s'ouvrira toujours sur ce cadrage et ce zoom.

### Carte « Protocoles »

Cochez les types de relevé prévus. Le téléphone de l'enquêteur n'affiche ensuite que les champs utiles.

| Protocole | Quand le cocher |
| --- | --- |
| Occupation–Rotation | Presque toujours : c'est l'enquête de base, avec durées et identification des véhicules. |
| Inventaire de l'offre | Pour recenser les places et leur réglementation. |
| Occupation–Respect | Pour mesurer le respect du stationnement payant : l'enquêteur saisit un indice de a à q par véhicule. |
| Zones de livraison | Pour étudier les aires de livraison, avec un pas de 10 minutes. |
| Temps de recherche (Sareco) | Pour chronométrer le temps mis à trouver une place. |

### Carte « Identification des véhicules (RGPD) »

Ce choix décide de ce que l'enquêteur note pour reconnaître un véhicule. Faites-le **avant** le premier passage : en changer pendant l'enquête rend les passages incomparables.

- **Empreinte visuelle seule (recommandé)** : catégorie, couleur et modèle approché. Aucune plaque n'est lue.
- **Fragment de plaque (3–4 caractères)** : seuls les premiers caractères sont gardés. Une plaque complète est refusée.
- **Hybride** : l'empreinte visuelle, plus un fragment facultatif pour lever les doutes.

Avec un fragment, choisissez la **Règle de troncature du fragment** :

| Règle | Exemple pour la plaque CD-287-XY |
| --- | --- |
| 4 premiers caractères (usage CERTU) | CD-28 |
| 3 chiffres centraux | 287 |
| Lettres + chiffres, sans le bloc final | CD-287 |

Si quelqu'un saisit une plaque complète par erreur, elle est tronquée avant tout enregistrement.

### Carte « Fiche signalétique CERTU »

Cette fiche décrit le quartier pour interpréter les résultats et comparer des communes entre elles.

- **Position dans l'agglomération** : de « IH — Inclus dans l'hypercentre » à « PR — Parc relais ».
- **Densité commerciale** : de « A — Aucun commerce » à « E — Commerces continus hypercentraux ». Elle module la lecture de la rotation.
- **Nombre moyen d'étages**, **Population de l'unité urbaine**.
- **Typologie de commune** : ville-centre, ville moyenne, pôle touristique du littoral, commune périurbaine, bourg. Elle sert à la vue consolidée de l'administration.
- **Activités périodiques** (balnéaire, marché, soirée, week-end…) et **Générateurs à proximité** (gare, hôpital, université, centre commercial, stade).
- **Notes** : toute remarque utile.

### Carte « Passages »

Cette carte fixe les heures des passages. Les deux boutons du haut remplissent des réglages types : **Standard 06 h–20 h** ou **CERTU 06 h 30–21 h 30**.

1. Réglez **Premier passage** et **Dernier passage**.
2. Choisissez le **Pas entre passages** : 1 h est le standard ; 10 min est réservé aux livraisons ; 20 min, 30 min, 3 h et 4 h sont aussi proposés.
3. Réglez la **Durée maximale d'une boucle (min)** : le temps maximal pour faire le tour du circuit. Elle doit rester inférieure au pas.
4. Cochez au besoin **Passage de nuit 00 h 30 (parc résidentiel)** ou **Coupure méridienne 12 h–14 h**.
5. Vérifiez la liste des passages affichée en dessous, par exemple « Passage 01 - 06:00 ».
6. Cliquez sur **Appliquer**. Le bouton indique le nombre de passages créés.

Si des relevés existent déjà pour un passage modifié, un avertissement orange prévient qu'ils ne seront plus rattachés. Fixez donc les passages avant le terrain.

### Carte « Météo et événements exogènes »

Notez ici tout ce qui peut expliquer un résultat inhabituel : pluie, travaux, marché, panne d'horodateurs, contrôle de police renforcé.

1. Choisissez **Météo**, **Événement** ou **Incident**.
2. Choisissez le code : par exemple « PL — Pluie légère » ou « Travaux de voirie (tronçon neutralisé) ».
3. Réglez la date et l'heure, ajoutez une précision (tronçon concerné, durée…).
4. Cliquez sur **Ajouter**.

### Carte « Évaluation avant / après »

Après une réforme du stationnement, refaites la même enquête pour mesurer l'effet. Cliquez sur **Dupliquer pour un relevé T1**.

L'outil crée une nouvelle campagne liée à celle-ci, dont le nom se termine par « — T1 ». Elle reprend le périmètre, les places, les tronçons et les circuits, sans aucun relevé. Les codes des places restent les mêmes, ce qui permet la comparaison. Le numéro suit la série : sur une campagne dont le nom se termine déjà par « — T1 », le bouton devient **Dupliquer pour un relevé T2**, et ainsi de suite, par exemple pour un relevé chaque année.

## Étape 2 : inventorier les places

L'inventaire est la liste de toutes les places et sections du périmètre, dessinées sur la carte avec leur réglementation. C'est la base de tous les calculs : une place oubliée fausse la capacité, donc tous les taux.

Ouvrez **Inventaire des places** dans le menu de gauche. L'écran montre un panneau d'outils à gauche et la carte à droite. Le panneau a trois onglets : **Édition**, **Carnet de terrain** et **SIG et IA**.

Trois façons de constituer l'inventaire, combinables :

- dessiner les places à la main sur la vue aérienne (onglet **Édition**) ;
- importer un inventaire qui existe déjà dans un logiciel de cartographie (onglet **SIG et IA**) ;
- laisser l'IA proposer les places visibles sur la vue aérienne, puis les vérifier (onglet **SIG et IA**).

### La carte

- **Recentrer** : recadre la carte sur toutes les places.
- **Réglementation** / **Vérification** : colore les places selon leur règle, ou selon leur état de vérification.
- **Cotes** : affiche les longueurs sur la carte.
- L'échelle (par exemple 1:500) s'affiche à côté.
- La légende, en bas, donne pour chaque réglementation le nombre d'objets et la capacité. Un clic sur une ligne de légende sélectionne toutes les places concernées.

Une place en pointillés est encore à vérifier. Le symbole ◐ signale une place cachée sur la vue aérienne (arbres, ombre).

### Les cinq outils de l'onglet Édition

Choisissez l'outil en haut du panneau. Une aide d'une ligne rappelle son usage, sous les boutons et sur la carte.

| Outil | À quoi il sert |
| --- | --- |
| Sélection | Choisir une ou plusieurs places pour les modifier, les déplacer ou les supprimer. |
| Place | Poser une place à la fois, d'un clic. |
| Rangée | Poser d'un coup une file de places identiques le long d'un trottoir. |
| Section | Tracer un linéaire de trottoir sans marquage au sol. |
| Lasso | Entourer à la souris un groupe de places pour les sélectionner. |

Avant de poser des places avec **Place**, **Rangée** ou **Section**, réglez deux listes :

- **Réglementation des nouveaux objets** : gratuit, zone bleue, payant rotatif, livraison, PMR…
- **Implantation** : la façon dont les voitures sont garées.

| Implantation | Dimensions par défaut |
| --- | --- |
| Parallèle (créneau) | 5,00 × 2,20 m |
| Perpendiculaire (bataille) | 5,00 × 2,50 m |
| En épi à 45° | 5,00 × 2,50 m |
| En épi à −45° | 5,00 × 2,50 m |

### Poser une place

1. Choisissez l'outil **Place**.
2. Réglez la réglementation et l'implantation.
3. Cliquez sur la carte à l'endroit de la place. Elle s'aligne seule sur la place voisine ou sur le tronçon le plus proche.
4. Recommencez pour chaque place.

### Poser une rangée de places

C'est l'outil le plus rapide pour une rue entière.

1. Choisissez l'outil **Rangée**.
2. Réglez la réglementation et l'implantation.
3. Choisissez **Pas** (la distance entre deux centres de places, en mètres) ou **Nombre** (le nombre de places voulu).
4. Cliquez sur la carte au centre de la première place, puis au centre de la dernière.
5. Le panneau indique combien de places tiennent sur cette longueur. Cliquez sur **Créer la rangée**, ou sur **Annuler** pour recommencer.

### Tracer une section sans marquage

1. Choisissez l'outil **Section**.
2. Cliquez sur la carte le long du trottoir, point par point.
3. Le panneau calcule la capacité : 5,00 m par véhicule, arrondi à l'entier inférieur.
4. S'il y a des bateaux ou des potelets, tapez la vraie capacité dans **Capacité retenue (si bateaux, potelets…)**.
5. Cliquez sur **Terminer la section**, ou double-cliquez, ou appuyez sur **Entrée**. **Retirer le dernier sommet** annule le dernier point posé.

### Modifier une ou plusieurs places

1. Choisissez l'outil **Sélection** et cliquez sur une place. Maintenez **Maj** pour en ajouter d'autres.
2. Pour sélectionner toute une rue, utilisez la liste **Sélectionner…** : un tronçon, **Tout l'inventaire (Ctrl+A)** ou **Objets hors tronçon**.
3. Sur la carte, faites glisser la poignée ✥ pour déplacer, la poignée ↻ pour pivoter.
4. Au clavier : les flèches décalent la sélection, **+** et **−** la font pivoter de 5°.
5. Les boutons **−5°**, **+5°** et **90°** font de même. **Supprimer** efface la sélection (touche **Suppr**).

Avec une seule place sélectionnée, sa fiche s'affiche sous la liste :

- **Code (unique)**, **Vérification** et **Réglementation** ;
- **Implantation**, **Azimut (°)**, **Longueur (m)**, **Largeur (m)** ;
- pour une section : **Longueur tracée** et **Capacité retenue** ;
- **Tronçon**, **Côté**, **Rue**, équipements (bateau, potelets, borne IRVE, arceaux vélos, horodateur) et **Notes**.

Pour une file de places identiques, utilisez **Dupliquer en série** : indiquez le nombre de copies et le pas en mètres, puis cliquez sur **Dupliquer**.

Avec plusieurs places sélectionnées, une fiche commune permet de changer d'un coup la réglementation, la vérification ou le tronçon.

Les boutons **Annuler (Ctrl+Z)** et **Rétablir (Ctrl+Y)**, à côté du titre **Inventaire**, défont et refont vos dernières actions.

### Numéroter les places

Chaque place reçoit un code à sa création : P01, P02… pour les places, S01… pour les sections. Pour renuméroter proprement, dans l'ordre de la rue, utilisez la carte **Numérotation séquentielle**.

1. Réglez **Préfixe places**, **Préfixe sections**, **Chiffres** (nombre de chiffres), **Départ** et **Pas**.
2. Choisissez la **Parité** : **Continue**, **Pairs (côté pair)** ou **Impairs (côté impair)**.
3. Choisissez **Tout** ou la sélection, puis l'ordre : **Le long de l'axe** de la rue ou **Ordre de clic**.
4. Cliquez sur **Renuméroter**.

Un numéro déjà utilisé ailleurs est sauté automatiquement. Renumérotez de préférence avant le terrain : après, les codes changent aussi dans les exports.

### Onglet « Carnet de terrain » : vérifier sur place

Cet onglet sert à contrôler l'inventaire dans la rue, tablette ou téléphone en main.

1. Cliquez sur **Me localiser** pour suivre votre position sur la carte.
2. La liste **Statut par tronçon** montre, pour chaque rue, combien de places sont confirmées. Le bouton **Valider** confirme toute une rue d'un coup.
3. Le filtre **À vérifier** liste les places restant à contrôler ; **Toutes** les montre toutes.
4. Pour une place, la fiche **cotes relevées** permet de saisir la longueur, la largeur, la capacité constatée, la distance entre obstacles et les équipements.
5. Cliquez sur **Vérifiée sur terrain**. Si la place était cachée sur la vue aérienne, cliquez sur **Masque levé : marquage confirmé**.

### Onglet « SIG et IA » : importer, exporter, détecter

**Importer un inventaire existant.** Cliquez sur **Choisir un fichier…** et choisissez un fichier GeoJSON ou un Shapefile zippé (.zip contenant .shp, .dbf et .prj). Le Lambert-93 est converti automatiquement.

Une fenêtre d'import s'ouvre :

1. Indiquez quelle colonne du fichier contient l'identifiant, la réglementation, la capacité et le nom de voie.
2. Choisissez une **Réglementation par défaut** pour les valeurs non reconnues. La ligne **Correspondance des valeurs** montre comment chaque valeur du fichier sera traduite.
3. Cochez au besoin **Conserver les identifiants du fichier**.
4. Cliquez sur **Importer**. Le bouton indique le nombre d'entités.

Les points deviennent des places à orienter, les polygones des places ou des sections, les lignes des sections sans marquage.

**Exporter pour QGIS / ArcGIS.** Quatre boutons exportent les places et sections, ou les tronçons, en WGS84 (EPSG:4326) ou en Lambert-93 (EPSG:2154).

**Orthophoto de drone (GeoTIFF).** **Superposer un GeoTIFF** affiche votre propre image aérienne sous les places, avec un curseur d'opacité. L'image reste sur votre poste ; **Retirer le calque** la masque.

**Pré-inventaire automatique (IA).** Cette fonction demande la reconnaissance visuelle activée sur le serveur.

1. Cadrez la carte sur une ou deux rues.
2. Cliquez sur **Détecter les places sur la vue**. L'IA propose les places marquées visibles, avec un score de confiance.
3. Toutes les propositions restent « à vérifier ». Les boutons **≥ 80 %** et **< 80 %** sélectionnent chaque groupe pour le contrôler.
4. Cliquez sur **Valider les ≥ 80 %** pour accepter les plus sûres, et sur **Écarter les < 80 %** pour supprimer les autres.

**Zones occultées.** **Repérer les masques sur la vue** cherche les places cachées par les arbres ou les ombres. Au-delà de 45 % de surface cachée, la place passe « à vérifier sur place ». Ce calcul se fait sur le poste, sans serveur.

## Étape 3 : tronçons, secteurs et circuits

Cette étape range les places par rue (tronçons), regroupe les rues par quartier (secteurs), puis répartit les places entre les enquêteurs (circuits). Elle se fait sur l'écran **Tronçons & circuits**.

En haut de l'écran, une ligne résume l'état : nombre de places, de tronçons, de circuits, et de places **hors circuit**. Avant le terrain, ce dernier chiffre doit être à zéro : une place hors circuit ne sera jamais relevée.

L'écran a deux onglets : **Circuits** et **Tronçons & secteurs**. Commencez par le second.

### Créer les tronçons

Un tronçon regroupe les places contiguës d'un même côté de rue. Les résultats sont ensuite calculés rue par rue.

1. Ouvrez l'onglet **Tronçons & secteurs**.
2. Sur la carte, cliquez sur les places d'un même côté de rue, entre deux carrefours. Le panneau affiche **Sélection : n place(s)**.
3. Cliquez sur **Créer un tronçon**. L'outil propose le nom de la voie et le côté pair ou impair, à partir de la Base Adresse Nationale.
4. Recommencez pour chaque côté de rue. **Vider** annule la sélection en cours.

Dans la liste **Tronçons**, chaque tronçon peut ensuite être complété :

- le nom de la voie, si la proposition est fausse ;
- le **côté** : Pair, Impair, Terre-plein ou Les deux ;
- le **secteur** de rattachement ;
- la **densité commerciale** de A à E, propre à cette rue.

Un clic sur le code du tronçon (T01…) sélectionne ses places sur la carte. **Supprimer le tronçon** le retire sans supprimer les places.

### Créer les secteurs

Un secteur regroupe plusieurs tronçons, par exemple « Hypercentre » et « Faubourg ». Il permet de comparer les quartiers dans les analyses et dans l'observatoire.

1. Dans la carte **Secteurs**, tapez un nom dans **Nouveau secteur (ex. Gare)**.
2. Cliquez sur **Ajouter**.
3. Dans la liste **Tronçons**, choisissez ce secteur pour chaque tronçon concerné.

### Créer un circuit

Un circuit est la tournée d'un enquêteur : ses places, dans l'ordre où il les longe.

1. Ouvrez l'onglet **Circuits** et cliquez sur **+ Circuit**. Il reçoit une lettre et une couleur.
2. Cliquez sur la carte du circuit pour l'ouvrir, puis réglez **Nom**, **Enquêteur affecté** et **Mode de déplacement** (**À pied** ou **À vélo**).
3. Cliquez sur **Construire sur la carte**. Le bouton devient **Construction en cours**.
4. Sur la carte, cliquez sur les places, ou sur des tronçons entiers, **dans l'ordre de marche**.
5. Cliquez à nouveau sur le bouton pour terminer.

Une place n'appartient qu'à un seul circuit. Si vous ajoutez une place d'un autre circuit, elle en est retirée et un message le signale.

**Découpage automatique** crée d'un coup des circuits équilibrés à partir de toutes les places. C'est un bon point de départ, à ajuster ensuite à la main.

### Ajuster l'ordre de passage

La liste numérotée des étapes montre l'ordre de passage. Pour chaque place :

- les flèches **↑** et **↓** la montent ou la descendent ; vous pouvez aussi la faire glisser ;
- le bouton chronomètre pose un **jalon horaire** (voir ci-dessous) ;
- la croix la retire du circuit.

**Inverser le sens** retourne tout le circuit. Les petits boutons **⇄ T01**, **⇄ T02**… inversent le sens d'un seul tronçon.

### Vérifier la charge du circuit

Sous le nom de chaque circuit, une jauge indique si l'enquêteur pourra finir sa boucle avant le passage suivant. Elle affiche par exemple « 18 places / plafond 200 par heure · boucle estimée 12 min ».

| Mode | Plafond par heure |
| --- | --- |
| À pied | 200 places |
| À pied, avec le protocole Occupation–Respect | 120 places |
| À vélo | 400 places |

La jauge est verte sous 85 %, orange de 85 à 100 %, rouge au-delà. En rouge, scindez le circuit en deux : sinon, un passage ne sera pas terminé avant le suivant.

### Poser des jalons horaires

Un jalon fait attendre l'enquêteur s'il est en avance, pour que chaque place soit relevée à la même heure à chaque passage. Exemple : avec un jalon de 30 minutes sur la place P12, le passage de 9 h ne repart pas de P12 avant 9 h 30.

1. Dans la liste des étapes, cliquez sur le bouton chronomètre de la place.
2. La fenêtre **Jalon horaire : minutes après le départ du passage** s'ouvre. Tapez le nombre de minutes, puis validez.
3. Le jalon apparaît dans la liste (par exemple « +30 min ») et sur la carte.

Pour retirer un jalon, rouvrez la fenêtre et videz le champ. Sur le téléphone, l'enquêteur en avance voit « Point d'attente : reprise à 09:30 » et un compte à rebours ; le téléphone vibre quand il peut repartir.

### Donner le circuit à l'enquêteur : le QR code

L'enquêteur n'a besoin ni de compte ni de mot de passe. Il scanne un QR code qui ouvre directement son circuit sur son téléphone.

1. En bas du circuit, cliquez sur **Créer le lien et le QR code**.
2. Attendez le message **Prêt : scannez avec l'appareil photo du téléphone**.
3. L'enquêteur scanne le QR code avec l'appareil photo de son téléphone, connecté au même Wi-Fi que le serveur.

Vous pouvez aussi lui envoyer le lien écrit sous le QR code : il le collera dans **Rejoindre un circuit** sur l'accueil.

Le lien ne donne accès qu'à ce circuit. Il reste valable jusqu'au lendemain de la fin de la campagne, et au moins deux jours. En cas de téléphone perdu, cliquez sur **Régénérer le lien (révoque l'ancien)** : l'ancien lien cesse de fonctionner.

## Étape 4 : relever sur le terrain

Cette section s'adresse aux enquêteurs. Tout se fait au pouce sur un téléphone, même sans réseau : les saisies partent vers le serveur dès que le réseau revient.

### Avant de partir

- Chargez complètement le téléphone et emportez une batterie de secours.
- Connectez le téléphone au même Wi-Fi que le serveur pour ouvrir le circuit.
- Scannez le QR code du circuit avec l'appareil photo, ou collez le lien reçu dans **Rejoindre un circuit** sur l'accueil.
- La première fois, acceptez l'avertissement de sécurité du navigateur (voir « Installer et démarrer »), puis autorisez la localisation.
- Sur l'écran du circuit, touchez **Télécharger le fond de carte du circuit** pour avoir la carte même sans réseau.

### L'écran du circuit

L'écran d'accueil du circuit montre :

- le nom du circuit, le mode (à pied ou à vélo) et le mode d'identification (empreinte visuelle, fragment ou hybride) ;
- le nombre de places et le trajet, par exemple « P01 → P18 » ;
- deux options : **Boutons XXL (vélo, plein soleil)** et **Commande vocale** (si le navigateur la permet) ;
- la liste des passages de la journée, avec pour chacun l'heure, le nombre de places relevées et l'état **À faire**, **En cours** ou **Terminé**. Le passage de l'heure actuelle est signalé.

En haut à droite, l'indicateur de synchronisation et un bouton bouclier. Ce bouton ouvre l'**ordre de mission et la notice RGPD**, à montrer à un riverain qui pose des questions.

### Faire un passage

1. Touchez le passage voulu dans la liste.
2. Touchez le grand bouton **Démarrer le passage de 09 h** (l'heure change selon le passage).
3. L'écran de saisie s'ouvre sur la première place. Le bandeau du haut indique le circuit, l'heure, la place et la progression, par exemple « Place P03 — 03 / 18 ».
4. Une petite carte montre où vous êtes et quelle place relever.
5. Saisissez la place (voir ci-dessous). L'écran passe seul à la place suivante.
6. Quand toutes les places sont faites, l'écran **Fin du circuit** apparaît. Touchez **Terminer le passage**.

Si vous quittez l'application en cours de route, le bouton devient **Reprendre le passage** : vous repartez exactement de la dernière place. Un passage terminé peut être rouvert avec **Corriger le passage**.

### Saisir une place

La carte de la place affiche son code en gros, sa réglementation et le nom de la rue. Trois cas se présentent.

**La place est vide.** Touchez **Libre**. Si un véhicule était là au passage précédent, le bouton indique « Libre (le véhicule est parti) ».

**Le même véhicule qu'au passage précédent est toujours là.** L'écran rappelle le véhicule vu, par exemple « Toujours présent ? \[Citadine · Blanc\] ». Touchez **= Même véhicule**. C'est le geste le plus fréquent et le plus rapide.

**Un véhicule est garé, et c'est un nouveau.** Décrivez-le :

1. Touchez sa carrosserie : **Citadine**, **Berline / Break**, **SUV / 4x4**, **Utilitaire / Fourgon**, **Monospace / Ludospace** ou **Deux-roues / Autre**.
2. Touchez sa couleur parmi les huit pastilles : blanc, noir, gris / argent, bleu, rouge, vert, jaune / orange, marron / beige.
3. En empreinte visuelle seule, la saisie s'enregistre toute seule après la couleur.
4. Si la campagne utilise un fragment de plaque, tapez-le dans le champ **Fragment**, puis touchez **Enregistrer P03 : occupée**. Seuls les premiers caractères sont gardés, selon la règle de la campagne.

Après chaque saisie, un message confirme l'enregistrement avec un bouton **Annuler**, utile en cas de doigt qui glisse.

### Les aides à la saisie

- **Viser** : ouvre l'appareil photo pour cadrer le véhicule. Touchez **Analyser** : le téléphone calcule la couleur dominante, puis propose la carrosserie et un modèle approché si la reconnaissance visuelle est active. Touchez **Utiliser** pour reprendre la proposition, ou **Recommencer**. L'image n'est jamais enregistrée et la zone de la plaque est pixellisée avant analyse.
- **Dicter** (bouton micro, à côté du champ Fragment) : le téléphone écoute une suite de caractères, par exemple « C D 2 8 7 ».
- **Plaque illisible** (mode fragment) ou **Non identifiable** : le véhicule est là mais impossible à identifier (obscurité, bâche…).
- **Commande vocale** : une fois activée, dites par exemple « libre », « même », « citadine blanche », « suivant », « précédent », « hors case » ou « plaque C D 2 8 ». Aucun son n'est enregistré : seule la transcription est interprétée.

### Les cas particuliers

Touchez **États particuliers et gabarits** sous la carte de la place pour ouvrir ces options :

- **Neutralisée** : place indisponible (travaux, benne, terrasse, déménagement). Elle sort de la capacité.
- **Exempté** : véhicule de police, de médecin ou GIG-GIC. Il sort de la capacité.
- **Arrêt / manœuvre** : conducteur au volant, dépose-minute, manœuvre. Le véhicule n'est pas compté comme stationné.
- **Ajouter un 2ᵉ véhicule sur cette place** : par exemple deux motos sur une place. Le second est noté P03-B.
- **Occupe aussi la place suivante** : un véhicule à cheval sur deux places. L'écran saute alors la place suivante.

Selon les protocoles de la campagne, d'autres boutons apparaissent :

- en **Occupation–Respect**, une rangée **Titre / disque** pour choisir l'indice de respect (ticket valide, dépassement, non payé, avec ou sans PV) ;
- sur une aire de livraison avec le protocole **Zones de livraison**, les boutons **Manutention constatée**, le type de véhicule (fourgonnette, camion / PL, véhicule particulier, 2 roues) et le compteur **Double file à 50 m**.

### Saisir une section sans marquage

Une section accueille plusieurs véhicules. La carte affiche le nombre saisi et la capacité, par exemple « 3 / 5 ».

1. Si des véhicules étaient là au passage précédent, l'écran les liste : touchez **=** devant chacun de ceux qui sont toujours là.
2. Pour un nouveau véhicule, touchez **+ Véhicule sur la section**, décrivez-le, puis touchez **Ajouter ce véhicule**. Saisissez-les dans l'ordre où vous les longez.
3. Si la section est vide, touchez **Section vide (0)**.
4. Touchez **Valider S01 : n véhicule(s)**.

### Saisir un véhicule hors case

Un véhicule garé hors d'une place autorisée (trottoir, double file, passage piéton…) se saisit à part, sans interrompre le circuit.

1. Touchez le bouton **+ Hors-case**, toujours visible pendant la saisie.
2. Vérifiez la place de rattachement proposée selon votre position GPS. Touchez **Actualiser** si besoin, ou choisissez une autre place dans **Rattaché à**.
3. Choisissez l'**Infraction (code CERTU)** : sur trottoir, à cheval sur trottoir, double file, passage piéton, piste ou bande cyclable, arrêt de bus, zone de livraison occupée, autre interdit matérialisé.
4. Cochez au besoin **Côté opposé de la rue**.
5. Pour savoir s'il reste longtemps, touchez **+ Identifier le véhicule** (facultatif).
6. Touchez **Enregistrer et revenir au circuit**. L'écran revient à la place où vous en étiez.

### Naviguer et corriger

La barre du bas a trois boutons :

- **‹ Précédent** et **Suivant ›** : passer d'une place à l'autre sans saisir.
- **Historique** : les cinq dernières saisies. **Corriger** rouvre une place ; **Annuler** efface la saisie.

Une place déjà relevée affiche un bandeau orange « Déjà relevée à 09:12 ». Une nouvelle saisie la corrige en gardant l'heure d'origine, et la marque comme corrigée.

À la fin du circuit, l'écran **Fin du circuit** liste les **Places non relevées**. Touchez un code pour y retourner, puis touchez **Terminer le passage**.

### Les jalons horaires

Si vous arrivez en avance sur une place avec un jalon, le téléphone vibre et affiche **Point d'attente : reprise à 09:30** avec un compte à rebours. Attendez sur place. À l'heure, il vibre de nouveau et affiche « Heure de reprise atteinte : continuez le circuit ».

## Suivre le terrain en direct

Pendant le relevé, le chargé d'études suit les enquêteurs depuis son bureau sur l'écran **Supervision terrain**. Les saisies y arrivent en temps réel dès que les téléphones ont du réseau.

Sous le titre, une ligne indique si le suivi est en direct (« temps réel ») ou limité aux données de ce poste (serveur absent), et si la campagne est ouverte ou verrouillée.

### Le tableau d'avancement

Le tableau croise les circuits (en lignes) et les passages (en colonnes). Chaque case montre :

- le nombre de places relevées sur le total, avec le pourcentage et une barre de progression ;
- l'heure de départ et la durée de la boucle ;
- une coche quand le passage est terminé, un point quand il est en cours.

La barre est verte pour un passage terminé, orange pour un passage en cours, grise sinon.

### La carte

La carte montre les places et la position des enquêteurs :

- une place pleine a déjà été relevée au passage en cours de son circuit ; une place vide reste à relever ;
- chaque enquêteur est repéré par une étiquette (circuit et place en cours).

Le bouton **Précharger le fond de carte du périmètre (hors ligne)** enregistre la carte sur le poste ou la tablette, pour travailler sans réseau.

### Enquêteurs connectés

Cette carte liste chaque téléphone actif : nom, circuit, passage, place en cours et progression. Le badge **en ligne** devient « vu à 09:41 » quand le téléphone ne donne plus de nouvelles.

### Les alertes

L'outil surveille quatre anomalies et les affiche dans la carte **Alertes**. Le lien **Ouvrir** mène à l'écran utile.

| Alerte | Ce qu'elle signale | Que faire |
| --- | --- | --- |
| Dérive horaire | Une boucle dure plus que le pas plus 5 minutes (65 minutes pour un pas d'une heure). | Appeler l'enquêteur ; scinder le circuit pour la prochaine fois. |
| Départ tardif | Un passage a démarré plus de 15 minutes après son heure. | Vérifier que l'enquêteur a bien démarré le bon passage. |
| Tronçon oublié | Un passage a été clôturé sans aucune saisie sur un tronçon. | Faire relever le tronçon, ou le signaler dans le rapport. |
| Rupture brutale | Un tronçon passe soudain à 0 % d'occupation, sans événement déclaré. | Vérifier sur place ; déclarer travaux ou manifestation dans la carte Météo et événements. |

Sans anomalie, la carte affiche « Aucune dérive horaire, aucun tronçon oublié, aucune rupture brutale ».

### Le journal d'audit

Le journal liste toutes les modifications, avec la date, l'auteur, l'objet, l'action, la valeur avant, la valeur après et le motif. Cochez **Corrections, suppressions et décisions uniquement** pour ne voir que l'essentiel.

Chaque correction garde la valeur saisie sur le terrain, son auteur, sa date et son motif. Rien n'est effacé sans trace.

### Contrôler et verrouiller la campagne

Une fois le terrain terminé et la grille corrigée, verrouillez la campagne. Ses données deviennent alors définitives et certifiées.

1. Cliquez sur **Contrôle qualité et verrouillage**, en haut de l'écran.
2. Lisez la liste de contrôle : passages relevés, passages encore en cours, observations pas encore reçues par le serveur, cas ambigus non tranchés, nombre de corrections.
3. Traitez chaque ligne marquée d'un avertissement avant d'aller plus loin.
4. Cliquez sur **Verrouiller et certifier**.

La campagne passe au statut « Clôturée » et plus personne ne peut la modifier, ni sur les postes ni sur le serveur. Les tableaux de bord et les exports portent le sceau « Données certifiées ».

L'outil calcule aussi une **empreinte SHA-256** : une sorte d'empreinte digitale des données. Si une seule valeur changeait, l'empreinte changerait, et la fenêtre afficherait « L'empreinte a changé depuis le verrouillage ».

Seuls l'administrateur et le chargé d'études peuvent verrouiller. Seul l'administrateur peut déverrouiller, avec le bouton **Déverrouiller (administrateur)**.

## Étape 5 : lire et corriger la grille de rotation

La grille se construit toute seule à partir des saisies terrain : il n'y a rien à recopier. Votre travail consiste à la relire, à trancher les cas douteux et à corriger les erreurs de saisie.

Ouvrez **Grille de rotation** dans le menu. C'est aussi l'écran qui s'ouvre quand on clique sur **Ouvrir** depuis l'accueil.

### Les chiffres du haut

Quatre indicateurs résument la campagne :

- **Places et sections analysées**, avec la capacité totale ;
- **Passages relevés**, sur le nombre prévu, avec le pas ;
- **Stationnements reconstitués** : le nombre de présences de véhicules retrouvées, et le volume en places × heures ;
- **Cas ambigus à trancher** : zéro est l'objectif avant de verrouiller.

En haut à droite, trois commandes :

- la liste **Tous les circuits**, pour n'afficher qu'un circuit ;
- **Notation « = »** ou **Identifiants** : soit un signe « = » quand le véhicule n'a pas changé, soit sa description complète dans chaque case ;
- **Grille CSV** : télécharge la grille pour un tableur.

### Lire la grille

Chaque ligne est une place ou une section, avec sa réglementation. Chaque colonne est un passage. Une colonne pâle correspond à un passage pas encore relevé.

| Dans une case | Signification |
| --- | --- |
| Libre | La place était vide. |
| Libre (arrêt) | Un véhicule était à l'arrêt ou en manœuvre, non compté. |
| Un code, par exemple « CIT-BLA » ou « CD-28 » | Un véhicule, désigné par son fragment de plaque, ou à défaut par l'abréviation de sa catégorie et de sa couleur (CIT-BLA = citadine blanche). |
| = | Le même véhicule qu'au passage précédent (en notation « = »). |
| Case surlignée | Le véhicule a été remplacé par un autre, sans que la place soit libre entre les deux. |
| N ou E, case hachurée | Place neutralisée (N) ou véhicule exempté (E) : hors capacité. |
| ↔ | Un véhicule à cheval sur la place voisine. |
| ILLISIBLE | Véhicule présent mais non identifié : compté comme occupé, mais exclu des durées s'il est isolé. |
| 3/5 · … | Une section : 3 véhicules pour 5 places estimées, puis leur description. |
| · | Place non relevée lors d'un passage pourtant fait. |

La colonne **Places × h** donne le volume de stationnement de chaque place. Sous la grille, des lignes de total donnent pour chaque passage : **Occupées**, **Taux**, **Hors case** et **Entrées / sorties**.

### Comment l'outil reconnaît un véhicule

D'un passage à l'autre, l'outil compare les deux véhicules vus sur la même place :

- un « = » saisi sur le terrain ou un fragment de plaque identique : c'est le même véhicule, sans doute possible ;
- sinon, il calcule un **score d'empreinte** de 0 à 1, qui pèse la catégorie, la couleur et le modèle ;
- à partir de 0,80, il conclut au même véhicule ; sous 0,60, à un véhicule différent ;
- entre 0,60 et 0,80, il ne tranche pas : le cas part dans la console des cas ambigus.

### Trancher les cas ambigus

La **Console des cas ambigus** liste les cas douteux, du plus incertain au moins incertain. Pour chacun, elle montre la place, les deux véhicules vus avec leur heure, et le score.

1. Lisez les deux descriptions. Aidez-vous au besoin des notes de l'enquêteur.
2. Cliquez sur **Fusionner (même véhicule)** ou sur **Séparer (nouveau véhicule)**.
3. Les durées et les graphiques se recalculent aussitôt.

Vos décisions sont listées sous la console. **Annuler la décision** remet le cas en suspens.

### Voir le détail d'une case

Cliquez sur une case de la grille. Une fenêtre s'ouvre, par exemple « P03 — Passage 03 - 09:00 ». Elle montre :

- ce qui a été saisi, avec l'heure exacte ;
- le stationnement reconstitué : combien de fois le véhicule a été vu, à quelles heures, sa durée et sa classe de durée ;
- les hors-case rattachés à la place ;
- la carte **Forcer le rapprochement avec** le passage précédent, avec les boutons **= Même véhicule** et **Véhicules différents**.

### Corriger une saisie (back-office)

Une erreur de saisie se corrige au bureau, sans toucher à l'heure d'observation. Exemple : la fiche papier témoin montre que l'enquêteur a touché « Libre » au lieu d'« Occupée ».

1. Cliquez sur la case concernée.
2. Cliquez sur **Corriger (back-office)**.
3. Modifiez l'**État**, la **Catégorie**, la **Couleur** ou le **Fragment de plaque**. Cochez au besoin **Même véhicule qu'au passage précédent**.
4. Remplissez le **Motif de la correction (obligatoire)**, en au moins cinq caractères.
5. Cliquez sur **Enregistrer la correction**.

La valeur terrain d'origine est conservée. La case affiche ensuite « Valeur terrain : … corrigée par … » avec la date et le motif, et la correction apparaît dans le journal d'audit.

### Les tableaux places × heures

En bas de l'écran, trois tableaux répartissent le volume de stationnement : **Par réglementation**, **Par tronçon** et **Par classe d'usager (durée)**. Ils montrent où et par qui l'espace est consommé.

## Étape 6 : durées, ratios et cartes

L'écran **Durées, ratios, carte** transforme la grille en résultats lisibles : un graphique des durées, les ratios CERTU avec leur appréciation, et une carte des tensions. Tout se recalcule dès qu'une saisie ou une correction arrive.

### Filtrer les résultats

En haut de l'écran, quatre listes restreignent tous les résultats de la page : **Tous les circuits**, **Tous les secteurs**, **Tous les tronçons** et **Toutes réglementations**. Exemple : choisissez un secteur pour obtenir ses seuls ratios.

Une campagne verrouillée affiche ici le sceau « Données certifiées ».

### Le graphique « Véhicules garés par classe de durée »

C'est le graphique de référence de la méthode CERTU. Pour chaque passage, une barre montre les véhicules présents, découpés par classe de durée : ventouses, sorties, entrées, puis très longues à très courtes durées.

- **Véhicules** ou **% capacité** : l'unité de l'axe vertical.
- **Graphique** ou **Tableau** : le même contenu en barres ou en chiffres.
- **PNG**, **SVG** et **CSV** : téléchargent le graphique en image (pour un rapport) ou les données (pour un tableur).

Sous le graphique, une pastille par classe donne le nombre de véhicules et leur part. Les événements saisis dans la carte **Météo et événements exogènes** apparaissent en **Annotations**.

### Le graphique « Flux d'entrées et de sorties »

Ce graphique montre, à chaque passage, les **entrées** (nouveaux véhicules) et les **sorties** (véhicules partis depuis le passage précédent).

Dessous, un contrôle vérifie que les comptes tombent juste : occupation au passage, égale à l'occupation précédente plus les entrées moins les sorties. Un écart s'explique par des places neutralisées, des véhicules à cheval ou des sections.

### Les ratios CERTU

Chaque ratio affiche sa valeur, sa formule et une appréciation colorée : vert pour une situation saine, orange pour une situation tendue, rouge pour un problème. Les repères dépendent du régime dominant du périmètre (gratuit, zone bleue, payant rotatif ou payant mixte).

| Ratio | Ce qu'il mesure | Repères |
| --- | --- | --- |
| Taux d'occupation moyen | Véhicules garés divisés par la capacité, sur les passages relevés | Moins de 80 % : facile. 80 à 90 % : satisfaisant. 90 à 95 % : tendu. 95 % et plus : difficile. |
| Occupation de pointe | Le passage le plus chargé, avec son heure | 95 % et plus : saturation à la pointe. |
| Taux de vacance moyen | La part de places libres | Moins de 5 % : trouver une place devient long. |
| Taux de congestion | Véhicules sur places et hors case, divisés par la capacité | Moins de 1 : pas de congestion. À partir de 1 : saturation, l'illicite compense le manque. Vers 1,1 : très difficile. 1,3 et plus : extrême. |
| Taux de rotation 9 h – 19 h | Véhicules différents garés, divisés par le nombre de places | Payant rotatif : 4 à 6. Zone bleue : 3 à 5. Payant mixte résidentiel : 2,5 à 3. Gratuit : 1,5 à 2,5. En dessous : sous-rotation. |
| Durée moyenne de stationnement | Somme des durées divisée par le nombre de véhicules (illisibles isolés exclus) | Payant rotatif : 1 h 30 à 2 h 30. Au-delà de 5 h : usage de type résidentiel. |
| Part des résidents | Véhicules vus au premier ou au dernier passage, ou de nuit | Payant rotatif : 5 à 30 %. Payant mixte : 30 à 45 %. Gratuit : jusqu'à 60 %. |
| Visiteurs courte durée (≤ 2 h) | La part des visiteurs restés 2 heures au plus | Pas de seuil : sert à décrire l'usage. |
| Places × heures occupées | Le volume total de stationnement, comparé à l'offre | Pas de seuil. |
| Densité de places autorisées | Places autorisées divisées par la surface du périmètre | Repère CERTU : 20 à 50 places par hectare. |

Deux conditions à connaître :

- la **part des résidents** n'est calculable que si le premier passage a lieu avant 7 h 30 et le dernier après 19 h, ou s'il existe un passage de nuit ;
- la **densité** n'apparaît que si le périmètre est dessiné (carte **Périmètre d'étude**).

### Les ratios d'occupation–respect

Si la campagne utilise le protocole Occupation–Respect, un second bloc calcule ses ratios à partir des indices a à q saisis sur le terrain.

| Ratio | Repères |
| --- | --- |
| Occupation des places payantes | 95 % et plus : difficile. Vers 90 % : satisfaisant. 80 à 90 % : facile. |
| Taux de respect (au sens large) | 0,70 et plus : très bon. Vers 0,60 : moyen. Vers 0,50 : faible. Moins de 0,35 : dérive. |
| Répression apparente (places payantes) | 0,30 et plus : bonne. Vers 0,20 : satisfaisante. Moins de 0,10 : insuffisante. |
| Taux d'illicites | Plus de 10 % : stationnement illicite significatif. |
| Répression des illicites | 0,30 et plus : bonne. Moins de 0,10 : insuffisante. |
| Part des cas particuliers | Pas de seuil : part des places spéciales. |
| Usage légitime des aires de livraison | 60 % et plus : usage majoritairement légitime. En dessous : détournement d'usage. |

### La carte des tensions

La carte colore chaque tronçon selon la mesure choisie :

- **Taux d'occupation** : vert sous 80 % (facile), orange de 80 à 95 % (tendu), rouge au-delà (saturé) ;
- **Durée moyenne** : du bleu clair (1 h ou moins) au bleu foncé (plus de 8 h).

Le **curseur temporel** fait défiler la journée passage par passage : on voit la saturation gagner le quartier à l'heure de pointe. Le bouton **Journée** revient à la moyenne de la journée.

Cliquez sur une place pour voir son **historique de la journée** : état à chaque passage, classe de durée et hors-case rattachés.

## Diagnostics

L'écran **Diagnostics** aide à expliquer les résultats et à préparer des décisions. Il a cinq onglets : **Profils d'usagers**, **Voitures-ventouses**, **Occupation ≠ rotation**, **Simulateur de régulation** et **Avant / après**.

### Profils d'usagers

Chaque stationnement reconstitué est rangé dans un profil, d'après sa durée et sa présence au premier et au dernier passage.

| Profil | Comment il est reconnu |
| --- | --- |
| Résident ventouse | Immobile toute la journée, présent du premier au dernier passage. |
| Résident pendulaire | Part le matin ou rentre le soir. |
| Actif pendulaire | Reste 4 à 13 heures en journée. |
| Visiteur | Reste moins de 4 heures. |

La partie **Véhicules récurrents dans le secteur** suit un même véhicule d'une place à l'autre, le matin puis au retour. Elle n'existe qu'avec un fragment de plaque : en empreinte visuelle seule, un véhicule ne peut pas être suivi d'une rue à l'autre.

### Voitures-ventouses

Cet onglet chiffre la place prise par les véhicules qui ne bougent pas de la journée. Il sert à argumenter auprès des commerçants et des élus.

- **Tronçons au-delà de 30 %** : les rues dont plus de 30 % des places sont immobilisées, dont les rues commerçantes (densité D ou E).
- **Places immobilisées** : ventouses et véhicules restés plus de 8 heures.
- **Clients potentiels par jour** : les visiteurs que ces places accueilleraient avec une rotation de 6 véhicules par place et par jour.

Le **Top 5 des tronçons les plus pénalisés** classe les rues. La carte **Chiffres clés pour les associations de commerçants** rédige un court texte prêt à l'emploi : cliquez sur **Copier** pour le coller dans un courrier.

### Occupation ≠ rotation

Deux rues aussi pleines l'une que l'autre peuvent fonctionner très différemment : l'une sert de nombreux visiteurs, l'autre est bloquée par quelques véhicules. Cet onglet le montre côte à côte.

1. Choisissez l'**Heure de référence**.
2. Choisissez deux tronçons, ou cliquez sur **Paire la plus parlante** : l'outil choisit deux rues d'occupation proche et de rotation très différente.
3. Comparez l'occupation, la rotation et la durée moyenne de chaque rue.

Sous les chiffres, une frise par rue montre chaque place sur une ligne, et chaque véhicule comme une bande allant de son premier à son dernier passage. La couleur de la bande indique sa classe de durée.

### Simulateur de régulation

Le simulateur estime l'effet d'une nouvelle réglementation sur une rue, avant de la décider.

1. Choisissez le **Tronçon**. La liste rappelle sa pointe et sa rotation.
2. Choisissez une mesure : **Zone bleue 1 h 30**, **Payant rotatif** ou **Rotation cible libre**.
3. Ajustez les curseurs : **Capacité du tronçon**, **Rotation observée**, **Rotation cible après régulation** (repère CERTU : 4,5 à 5,5), **Places immobilisées** et **Part des ventouses reportées vers un parc à 300–400 m**.
4. Lisez le **Bilan quotidien** : véhicules accueillis par jour avant et après, et le gain en clients potentiels sur le même espace public.

Le bilan détaille son calcul ligne par ligne. Il suppose que la règle est respectée : sans contrôle effectif, la rotation cible n'est pas atteinte.

### Avant / après

Cet onglet compare deux relevés du même périmètre : T0 avant une réforme, T1 après.

1. Créez le T1 depuis la campagne T0 : carte **Évaluation avant / après** de l'écran **Campagne**, bouton **Dupliquer pour un relevé T1**.
2. Réalisez l'enquête T1 après l'aménagement, avec les mêmes circuits.
3. Ouvrez l'onglet **Avant / après** et choisissez la campagne dans **Comparer avec**.

Le tableau **Écarts T1 − T0 par zone** compare deux zones : le périmètre modifié et la couronne tampon autour (250 m par défaut). Pour chacune, il donne le nombre de places, l'occupation, la rotation et les hors-case, avant et après, avec l'écart.

Les écarts d'occupation et de hors-case sont en points de pourcentage ; celui de la rotation, en variation relative. Une hausse de l'occupation ou des ventouses dans la couronne signale un report de stationnement vers les rues voisines.

Pour séparer le périmètre de sa couronne, l'outil a besoin du périmètre dessiné sur l'écran **Campagne**.

## Les autres enquêtes CERTU

L'écran **Autres enquêtes CERTU** complète l'enquête sur voirie par cinq relevés complémentaires de la méthode. Chacun a son onglet : **Hors voirie privé**, **Parcs et garages**, **Temps de recherche**, **Interviews cordon** et **Horodateurs et PV**.

### Le bilan de l'offre

En haut de l'écran, quatre chiffres additionnent toute l'offre de stationnement du secteur :

- **Voirie (licite banalisée)** : les places de l'inventaire ouvertes à tous, plus les places réservées ;
- **Parcs publics et garages** : les ouvrages saisis dans l'onglet du même nom ;
- **Privé hors voirie** : cours, parkings d'immeubles, avec les places vides inutilisées ;
- **Offre totale du secteur**, et sa densité en places par hectare si le périmètre est dessiné.

### Hors voirie privé

Cet onglet recense les places privées : cours, parcs sous immeuble, entrepôts.

1. Cliquez sur la carte à l'emplacement de l'accès (bateau, porche, rampe).
2. Remplissez la **Fiche hors voirie** : **Nature** (cour, parc sous immeuble, entrepôt…), **Affectation** (logement, bureau, activité…), **Adresse de l'accès**, **Capacité totale**, **Places vides inutilisées**, **Louées à l'extérieur** et **Syndic / gardien (contact professionnel)**.
3. Cliquez sur **Enregistrer l'accès**.

Le repère de densité du privé est d'environ 30 places par hectare.

### Parcs et garages

Cet onglet décrit les parkings publics et les garages du secteur.

1. Cliquez sur la carte à l'entrée du parc.
2. Remplissez la **Fiche d'ouvrage** : **Nom**, **Type** (aérien en silo, souterrain, terre-plein ou enclos), capacité publique, occupation observée, tarifs de la 1re et de la 2e heure, abonnement mensuel, nombre d'abonnés, tarif de la voirie voisine et **Fréquence de saturation** (de « H — chaque jour aux heures de pointe » à « JAM — jamais »).
3. Cliquez sur **Enregistrer l'ouvrage**.

Pour chaque ouvrage, trois indicateurs sont calculés :

- **Cohérence tarifaire** : l'abonnement divisé par le tarif de la 1re heure. Le repère est d'environ 70.
- **Coefficient d'usage** : abonnés comptés pour deux tiers, plus l'occupation horaire, rapportés à la capacité.
- **Saturation** : la fréquence de saturation déclarée.

### Temps de recherche

Cette enquête, dite méthode Sareco, mesure le temps qu'un automobiliste met à trouver une place. Un enquêteur en voiture joue l'automobiliste, avec le GPS du téléphone.

1. Cliquez sur la carte la destination fictive. Un cercle de 250 m se dessine autour.
2. Au moment d'entrer dans le cercle, cliquez sur **Démarrer la recherche**. Le chronomètre et la distance parcourue s'affichent.
3. Une fois garé, cliquez sur **Place trouvée ici**. **Abandonner** annule la mesure.

La recherche s'arrête seule en échec : « Échec 20' » après 20 minutes et plus de 1 km, « Échec 30' » après 30 minutes sous 1 km.

Sans GPS, ouvrez **Saisie manuelle d'une recherche (sans GPS)** : indiquez les minutes, les mètres en voiture et les mètres à pied, puis cliquez sur **Ajouter**.

Les indicateurs donnent la durée moyenne de recherche, la distance moyenne en voiture, la vitesse commerciale et la marche finale moyenne.

### Interviews cordon

Une interview cordon dure 30 secondes : on interroge un automobiliste qui vient de se garer, pour savoir d'où il vient et où il va.

1. Touchez son profil : **Résident**, **Actif** ou **Visiteur**.
2. Touchez son motif : **Achat**, **Travail**, **Loisir** ou **Démarche**.
3. Touchez sa durée prévue : de **< 1 h** à **Journée**.
4. Touchez sa satisfaction : **Mécontent**, **Moyen** ou **Satisfait**.
5. Sur la carte, pointez le lieu de stationnement, puis sa destination finale. La distance à pied s'affiche. **Repointer** recommence le pointage.
6. Cliquez sur **Enregistrer**.

Le tableau **Flux entre quartiers** montre, quartier par quartier, les internes, ceux qui viennent d'ailleurs et ceux qui se garent ici pour aller ailleurs. Il fait ressortir les quartiers qui accueillent un report de stationnement.

### Horodateurs et PV

Cet onglet confronte les recettes des horodateurs à l'occupation mesurée sur le terrain.

1. Saisissez une année d'exploitation : **Année**, **Recettes TTC (€)**, **Heures payées**, **Transactions (tickets, paiements mobiles)**, **Tarif moyen 1re heure (€)**, **PV / FPS émis**, **Jours payants par an** et la **Plage payante**.
2. Cliquez sur **Enregistrer**. Vous pouvez aussi cliquer sur **Importer un CSV** ; le bouton **Modèle CSV** télécharge un fichier exemple à remplir.

Quatre indicateurs sont calculés :

| Indicateur | Repère |
| --- | --- |
| Durée moyenne payée | Heures payées divisées par le nombre de transactions. |
| Heures payées par place et par an | Environ 1 200 heures sur une voirie rotative bien exploitée. |
| PV par place et par mois | Environ 2. |
| Taux de non-paiement réel | Part des heures occupées mesurées qui n'ont pas été payées. Orange au-delà de 30 %, rouge au-delà de 50 %. |

Le taux de non-paiement extrapole l'occupation relevée dans la plage payante à tous les jours payants de l'année. Il demande au moins un passage relevé dans cette plage.

Les enquêteurs peuvent saisir le temps de recherche et les interviews cordon ; les autres onglets sont réservés au chargé d'études et à l'administrateur.

## Étape 7 : exporter et produire le rapport

L'écran **Exports & rapport** produit tous les livrables : un paquet de fichiers pour les logiciels de cartographie et les tableurs, une fiche de conformité RGPD, un rapport A4 imprimable, et un accès par API.

### Les contrôles du haut

Avant d'exporter, regardez les quatre indicateurs en haut de l'écran :

- **Lignes d'observation** : le nombre de relevés exportés.
- **Jointure CSV ↔ GeoJSON** : la part des relevés qui retrouvent leur place sur la carte. Elle doit être de 100 %.
- **Contrôles RGPD** : le nombre de contrôles conformes sur cinq, par exemple 5 / 5.
- **Empreinte SHA-256** : l'empreinte du jeu de données, qui prouve qu'il n'a pas été modifié.

### Le paquet complet

Cliquez sur **Télécharger le paquet (.zip)**. Le bouton **Fichiers un par un** affiche la liste et permet de télécharger chaque fichier séparément.

| Fichier | Contenu |
| --- | --- |
| observations.csv | Les relevés normalisés, une ligne par observation |
| observations\_etendu.csv | Les relevés avec le passage, l'heure précise, le stationnement reconstitué et l'empreinte visuelle |
| places\_sections.geojson | La couche des places et sections, en WGS84 |
| places\_sections\_L93.geojson | La même couche en Lambert-93 |
| troncons.geojson | Les tronçons |
| circuits.geojson | Les circuits d'enquête |
| observations.geojson | Les positions GPS des relevés |
| grille\_rotation.csv | La grille occupation–rotation, en notation « = » |
| ratios.csv | Les ratios CERTU et les classes de durée |
| fiche\_signaletique.json | La fiche signalétique et les paramètres de la campagne |
| conformite\_rgpd.txt | Les contrôles de minimisation des données |
| indicateurs\_troncons.csv | Les indicateurs agrégés par tronçon, publiables en open data |

Les fichiers CSV utilisent le point-virgule comme séparateur et s'ouvrent directement dans un tableur français.

### Relier les relevés à la carte dans QGIS

La carte **Jointure dans QGIS** rappelle la marche à suivre :

1. Chargez **places\_sections.geojson** (ou sa version Lambert-93), puis **observations.csv** en texte délimité par « ; », sans géométrie.
2. Dans les propriétés de la couche places\_sections, ouvrez **Jointures** et cliquez sur **+**.
3. Choisissez la couche observations, le champ de jointure **id\_place\_ou\_section** et le champ cible **id**.

Les véhicules hors case portent le code de leur place de rattachement : ils se joignent aussi. Si des lignes ne trouvent pas leur place, l'écran les liste en rouge, avec leur numéro de ligne.

### La fiche de conformité RGPD

La carte **Conformité RGPD** vérifie automatiquement les règles de protection des données. Chaque contrôle affiche **conforme** ou **à corriger**, avec une explication.

- Aucune plaque complète, aucune image, ni numéro de série (VIN) ni propriétaire.
- Aucune image stockée.
- En mode visuel strict, aucun caractère de plaque ; avec fragment, des fragments conformes à la règle choisie.
- Une durée de conservation définie.
- Un contact affiché aux riverains sur l'ordre de mission.

Les deux derniers contrôles passent au vert dès que vous remplissez **Conservation des observations** et **Contact affiché aux riverains** sur l'écran **Campagne**.

Cliquez sur **Fiche de conformité (PDF)**. La fiche s'ouvre au format A4 : choisissez « Enregistrer au format PDF » dans la fenêtre d'impression.

### Le rapport de synthèse

Cliquez sur **Ouvrir le rapport imprimable**. Le rapport s'ouvre dans un nouvel onglet, mis en page au format A4 :

- une page de garde ;
- 1\. Fiche signalétique du secteur, avec l'offre réglementaire ;
- 2\. Occupation au fil de la journée ;
- 3\. Durées de stationnement ;
- 4\. Ratios CERTU, avec les tronçons les plus pénalisés par les voitures-ventouses ;
- 5\. Points noirs du stationnement hors case ;
- 6\. Recommandations, puis la méthode et l'empreinte d'intégrité.

Attendez la fin de la composition des cartes : la barre du haut affiche alors « Rapport composé en … s ». Cliquez ensuite sur **Imprimer / enregistrer en PDF (A4)**. **Retour à la campagne** ramène aux exports.

Sur l'écran des exports, sous le bouton d'ouverture du rapport, le tableau **Indicateurs par tronçon** donne pour chaque rue : capacité, taux moyen, pointe, rotation, durée moyenne, ventouses et hors-case.

### L'API pour les autres logiciels

La carte **API REST et open data** s'adresse au service informatique. Elle permet à d'autres logiciels de lire les données directement sur le serveur.

- **Documentation OpenAPI** ouvre la description complète des routes.
- Chaque route listée (campagne, places, observations, observations anonymisées, ratios, indicateurs par tronçon, grille) a un bouton **Tester** qui affiche la réponse.
- En mode comptes, **Copier mon jeton d'accès** copie la clé à transmettre au logiciel appelant.

Le paramètre `anonymise=1` produit la version publiable des observations. Les élus reçoivent toujours des observations sans fragment de plaque.

## Administration

L'écran **Administration**, en haut à droite, gère les accès et suit les communes dans la durée. Il a trois onglets : **Accès et rôles**, **Organisations et vue consolidée** et **Observatoire pluriannuel**.

### Accès et rôles

La carte **Session** montre qui est connecté sur cet appareil : identité, rôle et organisation. C'est là qu'on se connecte et qu'on se déconnecte (voir « Les rôles : qui peut faire quoi »).

La carte **Comptes** est réservée à l'administrateur connecté. Pour créer un compte :

1. Saisissez l'**Identifiant** de la personne.
2. Choisissez son **Rôle**.
3. Choisissez un **Code PIN (4 à 8 chiffres)**. Transmettez-le à la personne par un moyen sûr.
4. Choisissez son **Organisation**.
5. Cliquez sur **Créer ou mettre à jour le compte**.

Pour changer le rôle ou le code PIN d'une personne, refaites la même opération avec le même identifiant. Pour supprimer un compte, cliquez sur la croix au bout de sa ligne.

Les enquêteurs n'ont pas besoin de compte : le QR code de leur circuit leur donne un accès limité à ce circuit. Si le serveur tourne en mode atelier, les comptes créés ne seront exigés qu'au prochain démarrage avec `AUTH=on`.

La **Matrice des droits** résume ce que chaque rôle peut faire. Elle est reprise dans « Les rôles : qui peut faire quoi ».

### Organisations

Une organisation correspond à une commune ou à une intercommunalité. Un compte rattaché à une organisation ne voit que les campagnes de celle-ci ; l'administrateur voit tous les territoires.

1. Dans la carte **Organisations**, tapez le nom dans **Nom de la commune ou de l'EPCI**.
2. Cliquez sur **Ajouter**.
3. Dans la carte **Rattachement des campagnes**, choisissez l'organisation de chaque campagne.

Le tableau des organisations indique, pour chacune, le nombre de campagnes visibles et de comptes. Seul l'administrateur peut créer une organisation ou changer le rattachement d'une campagne.

### Vue consolidée

Cette vue compare les communes entre elles, avec des ratios rapportés à la capacité. Les communes sont regroupées par **typologie** (choisie dans la fiche signalétique de chaque campagne), ou à défaut par taille de population.

Cochez **Dernière campagne de chaque commune** pour ne garder que le relevé le plus récent de chacune.

### Observatoire pluriannuel

L'observatoire suit l'évolution d'une même commune d'une enquête à l'autre, année après année.

1. Choisissez la **Commune**.
2. Choisissez le **Secteur** : tout le périmètre d'étude, ou un secteur précis.
3. Saisissez la **Population de l'unité urbaine**, nécessaire au calcul des places payantes pour 1 000 habitants.
4. Dans **Campagnes de la série**, cochez les enquêtes à comparer.

Il faut au moins deux campagnes de la même commune. Pour la suivante, dupliquez la dernière campagne avec la carte **Évaluation avant / après** de l'écran **Campagne** : le bouton propose le relevé suivant (T1, puis T2, et ainsi de suite).

Quatre chiffres clés s'affichent, avec leur tendance :

- **Places payantes pour 1 000 habitants** : moins de 5 est un niveau faible, plus de 12 un niveau élevé ;
- **Offre payante / gratuite**, et la part payante de l'offre licite ;
- **Taux de respect**, si un relevé occupation–respect existe ;
- **Densité de places licites**.

Dessous, un petit graphique par indicateur montre son évolution : offre, occupation moyenne et de pointe, rotation, durée moyenne, part des ventouses, taux de respect. Le tableau **Fiche de suivi** reprend toutes les valeurs, campagne par campagne.

Deux boutons exportent ce suivi : **Fiche de suivi** ouvre une page imprimable, **CSV** télécharge les chiffres pour un tableur.

## Protection des données personnelles (RGPD)

L'outil est conçu pour étudier le stationnement sans identifier personne. Il n'enregistre jamais de plaque complète ni de photo, et ne publie que des statistiques agrégées.

### Ce qui est enregistré, et ce qui ne l'est pas

| Donnée | Enregistrée ? |
| --- | --- |
| État de la place, heure et position GPS du relevé | Oui |
| Catégorie, couleur et modèle approché du véhicule | Oui |
| Fragment de plaque (3 à 4 caractères) | Seulement si la campagne l'a choisi |
| Plaque complète | Jamais : une plaque complète saisie par erreur est tronquée avant tout enregistrement |
| Photo du véhicule | Jamais : l'image reste en mémoire du téléphone le temps de l'analyse, puis est effacée |
| Son de la voix (dictée, commande vocale) | Jamais : seule la transcription est interprétée |
| Informations sur les conducteurs ou les propriétaires | Jamais |

### Choisir le mode d'identification

Le mode se choisit dans la carte **Identification des véhicules (RGPD)** de l'écran **Campagne**, avant le terrain.

- **Empreinte visuelle seule** est recommandée : aucune plaque n'est lue. C'est le mode le plus protecteur.
- **Fragment de plaque** ou **Hybride** améliorent la reconnaissance des véhicules, notamment pour suivre un véhicule d'une rue à l'autre. Ne les choisissez que si l'étude le justifie.

### Qui voit quoi

- Les **élus** reçoivent toujours des observations sans aucun fragment de plaque.
- En mode comptes, chacun ne voit que les campagnes de son organisation ; un enquêteur ne voit que son circuit.
- L'export **open data** (`anonymise=1`) retire les fragments de plaque, le modèle, les noms des enquêteurs et l'identifiant des appareils. Il arrondit aussi les coordonnées au mètre près.

### Informer les riverains

Sur le terrain, l'enquêteur peut montrer l'**ordre de mission et la notice RGPD** (bouton bouclier en haut de l'écran du circuit). La notice indique :

- l'enquêteur, le circuit, le commanditaire, l'opérateur, la validité et le contact ;
- ce qui est fait : observation, empreinte anonyme, statistiques ;
- l'information prévue par l'article 13 du RGPD : responsable du traitement, finalité, base légale (mission d'intérêt public), données, destinataires et durée de conservation.

Remplissez donc **Maîtrise d'ouvrage**, **Contact affiché aux riverains** et **Conservation des observations** sur l'écran **Campagne** : ces champs alimentent la notice.

### Durée de conservation

La durée de conservation saisie figure dans la notice et dans la fiche de conformité. L'outil ne supprime pas les observations tout seul à l'échéance : un administrateur doit supprimer la campagne à la date prévue, une fois les résultats agrégés conservés.

Sur un poste ou un téléphone partagé, utilisez **Effacer les données de cet appareil** (onglet **Accès et rôles** de l'administration) en fin de mission.

### Services extérieurs

Deux fonctions font intervenir un service extérieur. Signalez-les à votre délégué à la protection des données.

- **La reconnaissance visuelle**, si elle est activée : le serveur envoie au service choisi (Google pour Gemini, Anthropic pour Claude) une petite image du véhicule, réduite et pixellisée sur la zone de la plaque par le téléphone. Le serveur ne l'écrit jamais sur disque et ne la journalise pas.
- **La dictée et la commande vocale** utilisent la reconnaissance vocale du navigateur. Selon le navigateur, elle peut passer par un service en ligne de son éditeur.

### La preuve de conformité

Chaque export comprend une fiche de conformité : contrôles automatiques, mesures techniques, durée de conservation, contact et empreinte SHA-256 du jeu de données. Elle s'imprime depuis l'écran **Exports & rapport** (voir « Étape 7 »).

## Le mode démonstration

Trois scénarios créent en un clic une campagne complète, avec des données simulées et des plaques fictives. Ils servent à découvrir l'outil, à former les équipes et à le présenter, sans aucun risque pour les vraies enquêtes.

### Les trois scénarios

| Bouton de l'accueil | Ce qu'il crée | Écran ouvert ensuite |
| --- | --- | --- |
| Charger le scénario Démo Jury | 20 places, 2 circuits, les passages de 7 h et 8 h déjà relevés, celui de 9 h à jouer en direct | Démo jury |
| Journée type 06 h–20 h (données simulées) | Une journée complète de passages, pour voir tous les graphiques et ratios | Durées, ratios, carte |
| Avant / après une réforme (T0 + T1, simulés) | Deux campagnes : un relevé T0 daté d'un an plus tôt, et un relevé T1 après le passage de deux rues en payant rotatif | Diagnostics, onglet Avant / après |

Le scénario avant / après alimente aussi l'observatoire pluriannuel de l'administration. Une campagne de démonstration se supprime comme les autres, avec **Supprimer** sur l'accueil.

### L'écran Démo jury

L'écran **Démo jury**, dans le groupe **Restituer** du menu, guide une présentation d'environ six minutes. Il a trois onglets.

**1 · Scénario et QR codes.** Le déroulé proposé :

1. **Préparation** : montrer l'inventaire (16 places et une section sans marquage, dont deux places cachées par les arbres) et les circuits A et B.
2. **Même occupation, rotation différente** : la grille montre 15 véhicules sur 20 places à 7 h et 8 h, mais aucun véhicule renouvelé sur A contre 6 sur B.
3. **Passage de 9 h en direct** : scanner un QR code avec un téléphone, toucher **Démarrer le passage de 09 h**, suivre la feuille de route affichée et ajouter le hors-case. La supervision et la grille se mettent à jour en temps réel.
4. **Traçabilité** : onglet 2.
5. **Valeur** : onglet 3.

Cet onglet montre aussi l'état du scénario, les QR codes des deux circuits (**Créer les liens manquants** si besoin) et la feuille de route du passage à saisir en direct. Les boutons du haut rechargent le scénario de départ.

**2 · Rejeu cartographique + grille CSV.** Le bouton **Rejouer** fait défiler les passages sur la carte, avec la position exacte de chaque saisie. Dessous, la grille est reconstruite à partir du fichier CSV exporté, pour prouver que l'export est complet. **Importer un CSV…** permet de tester un autre fichier.

**3 · Banc d'essai papier / smartphone.** Cet onglet compare la saisie sur téléphone à une fiche papier remplie en parallèle.

1. Cliquez sur **+ Saisir une fiche papier**.
2. Choisissez le circuit et le passage, puis recopiez la fiche : « X » ou vide pour libre, « = » pour le même véhicule, sinon l'identifiant noté.
3. Indiquez le **Temps de relevé terrain (s)** et le **Temps de ressaisie (s)** mesurés.
4. Cliquez sur **Enregistrer la fiche**.

L'outil compare alors les temps de relevé, le temps de dépouillement (zéro sur téléphone) et les erreurs relevées sur la fiche papier.

## Dépannage

La plupart des difficultés viennent du réseau, des droits ou d'un réglage oublié. Les tableaux ci-dessous partent de ce que vous voyez à l'écran.

### Sur le téléphone

| Ce que vous voyez | Pourquoi | Que faire |
| --- | --- | --- |
| Le QR code n'ouvre rien, ou la page ne se charge pas | Le téléphone n'est pas sur le même Wi-Fi que le serveur, le serveur est arrêté, ou le pare-feu bloque le port 8443 | Connectez le téléphone au bon Wi-Fi ; vérifiez l'adresse dans la carte **Serveur de synchronisation** de l'accueil ; demandez au service informatique d'ouvrir les ports 8787 et 8443. |
| « Connexion non privée » ou avertissement de sécurité | Le certificat du serveur est créé sur place, il n'est pas reconnu | C'est normal : choisissez de continuer vers le site, une fois par téléphone. |
| « Lien expiré : demandez un nouveau QR code » ou « Lien inconnu ou révoqué » | Le lien a dépassé sa date de validité, ou il a été régénéré | Demandez au chargé d'études un nouveau QR code (**Créer le lien et le QR code** ou **Régénérer le lien**). |
| « Circuit indisponible sur cet appareil » | Le circuit n'a jamais été téléchargé sur ce téléphone | Scannez le QR code avec du réseau, une première fois. |
| Pas de position, ou badge d'erreur GPS sur la carte | La localisation est refusée, ou la page n'est pas en HTTPS | Autorisez la localisation dans les réglages du navigateur ; ouvrez l'adresse en `https://`. Sans GPS, un hors-case est rattaché à la place en cours. |
| Le bouton **Viser** affiche une erreur | L'appareil photo est refusé, ou la page n'est pas en HTTPS | Autorisez l'appareil photo ; ouvrez l'adresse en `https://`. Vous pouvez toujours saisir carrosserie et couleur à la main. |
| La carte reste grise sur le terrain | Pas de réseau, et le fond de carte n'a pas été préchargé | Avant de partir, touchez **Télécharger le fond de carte du circuit**. La saisie fonctionne même sans carte. |
| L'option **Commande vocale** n'apparaît pas | Le navigateur ne permet pas la reconnaissance vocale | Utilisez les boutons, ou un autre navigateur. |
| « Rôle en lecture seule : la saisie est désactivée » | L'appareil est réglé sur un rôle sans droit de saisie (élu ou géomaticien) | Changez de rôle en mode atelier, ou rouvrez le circuit par son QR code. |

### La synchronisation

| Ce que vous voyez | Pourquoi | Que faire |
| --- | --- | --- |
| L'indicateur reste sur « 3 en attente » | Pas de réseau, ou serveur injoignable | Rien n'est perdu : les saisies partent seules au retour du réseau. Ne videz pas les données du navigateur et n'effacez pas l'appareil avant. |
| « Local (serveur absent) » | Le serveur est arrêté ou injoignable | Demandez au service informatique de lancer `npm start`. Les données restent sur l'appareil en attendant. |
| « Connexion requise pour synchroniser (Administration) » | Le serveur exige des comptes et personne n'est connecté | Connectez-vous dans **Administration**, carte **Session**. |
| « Session expirée : reconnectez-vous » | La session a expiré | Reconnectez-vous dans **Administration**. |
| « Cette campagne relève d'une autre organisation » | Votre compte appartient à une autre organisation | Demandez à l'administrateur de rattacher la campagne à votre organisation, ou de changer celle de votre compte. |

### Au bureau

| Ce que vous voyez | Pourquoi | Que faire |
| --- | --- | --- |
| Champs grisés, boutons inactifs | Votre rôle ne permet pas cette action, ou la campagne est verrouillée | Vérifiez votre rôle dans la barre du haut ; voir « Les rôles : qui peut faire quoi ». |
| « Campagne verrouillée : les données certifiées ne peuvent plus être modifiées » | La campagne a été certifiée | Seul l'administrateur peut la déverrouiller, dans **Contrôle qualité et verrouillage** (Supervision). |
| La recherche de commune échoue | Pas d'accès à Internet | Créez la campagne sans commune, puis saisissez le code INSEE sur l'écran **Campagne**. |
| **Détecter les places sur la vue** et la suggestion de modèle sont grisées | La reconnaissance visuelle n'est pas configurée sur le serveur | Le service informatique l'active (voir « Installer et démarrer »). Tout le reste fonctionne sans elle. |
| « Clé Gemini (GEMINI\_API\_KEY) invalide ou refusée », ou « Quota de reconnaissance atteint » | La clé Gemini est fausse, ou le quota de l'offre gratuite est épuisé | Vérifiez la clé dans Google AI Studio. Pour le quota, réessayez plus tard ou activez la facturation sur le projet Google. |
| « Gemini est saturé chez Google (modèles essayés : …), réessayez dans une minute » | Tous les modèles Gemini essayés sont restés surchargés chez Google, malgré plusieurs essais | Touchez **Analyser** une minute plus tard, ou relancez la détection des places. Il n'y a rien à régler : le serveur a déjà essayé chaque modèle plusieurs fois. |
| Avertissement « Des observations existent pour des passages modifiés » | Vous modifiez les heures de passage après le terrain | Cliquez sur **Annuler** dans la carte **Passages**, sauf erreur avérée. |
| Ratio « Part des résidents » non calculable | Les passages ne couvrent pas la journée | Il faut un premier passage avant 7 h 30 et un dernier après 19 h, ou un passage de nuit. |
| Pas de ratio de densité | Le périmètre n'est pas dessiné | Dessinez-le dans la carte **Périmètre d'étude** de l'écran **Campagne**. |
| Alerte « Dérive horaire » en supervision | La boucle est trop longue pour le pas | Scindez le circuit, ou passez-le à vélo. |
| Jointure inférieure à 100 % dans les exports | Des relevés visent une place supprimée ou recodée après le terrain | Lisez les lignes listées en rouge et rétablissez les codes des places concernées. |
| Le rapport s'imprime sans cartes | L'impression est lancée avant la fin de la composition | Attendez le message « Rapport composé en … s », puis imprimez. |
