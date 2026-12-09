Ce backlog produit consolidé rassemble l'intégralité des **76 User Stories** réparties en **12 Epics** pour couvrir l'ensemble du cycle de vie de la plateforme d'enquête de stationnement : du pré-inventaire cartographique assisté par IA (Volet 1) à la collecte terrain mobile-first conforme au RGPD (Volet 2), jusqu'au moteur de rapprochement spatio-temporel, aux ratios normalisés CERTU et au module de démonstration pour le jury du Hack'in Var.


---


## EPIC 1 — Cadrage de l'étude & Fiche signalétique urbaine (Référentiel CERTU)


### US-01 — Création et paramétrage général d'une campagne d'enquête `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chargé d'études** (collectivité ou agence d'urbanisme), je veux créer une nouvelle campagne d'enquête en définissant son intitulé, sa commune, son périmètre géographique et ses dates d'exécution, afin de centraliser et structurer l'ensemble des données d'une mission.
* **Spécifications fonctionnelles & règles métier :**
* Formulaire de création comprenant : nom de l'étude, code INSEE / commune, maîtrise d'ouvrage, bureau d'études ou service opérateur, date(s) d'enquête, statut (`Brouillon`, `Préparation`, `Terrain en cours`, `Clôturée`).
* Délimitation géographique du périmètre d'étude par dessin de polygone sur carte ou import d'un contour GeoJSON/Shapefile, avec calcul automatique de la superficie totale en hectares (nécessaire au calcul des densités à l'hectare).




* Alerte automatique si la date choisie coïncide avec un jour férié ou une période de vacances scolaires (paramétrable selon la zone académique) afin d'éviter les biais de représentativité.








* **Critères d'acceptation :**
* La validation du formulaire génère un identifiant unique de campagne (`study_id`) et ouvre l'espace de cartographie centré sur le polygone défini.
* La surface en hectares est calculée et enregistrée avec une précision à deux décimales.






### US-02 — Sélection du protocole méthodologique d'enquête `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chargé d'études**, je veux sélectionner le protocole d'enquête standardisé ou spécifique à déployer, afin que la plateforme adapte automatiquement les formulaires terrain, la fréquence des passages et les formules de ratios.
* **Spécifications fonctionnelles & règles métier :**
* Catalogue des protocoles disponibles :
1. *Enquête Occupation–Rotation* (standard Hack'in Var : relevé par place/section à pas régulier pour mesurer durées et rotation) ;




2. *Inventaire de l'offre et de la demande sur voirie* (photographie exhaustive à un instant T) ;




3. *Enquête Occupation–Respect* (contrôle tickets/disques, dépassements `< 10 min` / `> 10 min`, verbalisation) ;




4. *Étude des zones de livraison* (pas de 10 min, typologie véhicule, constat de manutention) ;




5. *Temps moyen de recherche d'une place* (protocole dynamique Sareco en voiture).








* Possibilité de combiner un inventaire initial avec une enquête de rotation sur le même périmètre.




* **Critères d'acceptation :**
* Le choix du protocole active uniquement les champs de saisie pertinents sur l'application mobile et pré-configure les tableaux de restitution correspondants.






### US-03 — Qualification urbaine normalisée (Fiche signalétique CERTU) `[P2 - Extension CERTU]`


* **Enoncé :** En tant que **chargé d'études**, je veux renseigner les caractéristiques morphologiques et socio-économiques du secteur étudié selon la nomenclature CERTU, afin de pouvoir comparer objectivement les ratios entre différents quartiers ou villes.




* **Spécifications fonctionnelles & règles métier :**
* Champs structurés selon la fiche signalétique standard :
* Position dans l'agglomération : `IH` (Inclus Hypercentre), `TIH` (Tangent Intérieur), `TEH` (Tangent Extérieur), `EH` (Extérieur Hypercentre), `PR` (Parc Relais) ;




* Densité commerciale : `A` (aucun commerce) à `E` (commerces continus hypercentraux) ;




* Nombre moyen d'étages du bâti et population de l'unité urbaine ;




* Activités périodiques (multi-sélection) : `B` (Balnéaire), `H` (Sports d'hiver), `E` (Estivale), `M` (Marché), `S` (Soirée), `W` (Week-end) ;




* Générateurs spécifiques à proximité : gare, hôpital, université, centre commercial, stade.












* **Critères d'acceptation :**
* La fiche signalétique est exportée en en-tête de chaque rapport PDF et intégrée aux métadonnées JSON/CSV de l'étude.






### US-04 — Paramétrage des fréquences de passage et des plages horaires `[P0 - MVP POC]`


* **Enoncé :** En tant que **chargé d'études**, je veux définir la plage horaire globale et la périodicité des passages d'une enquête de rotation, afin de planifier automatiquement les créneaux de tournée des enquêteurs.
* **Spécifications fonctionnelles & règles métier :**
* Plage standard configurable (par défaut `06:00` à `20:00` avec départ toutes les heures, soit 15 passages, ou `06:30` à `21:30` selon le guide CERTU).




* Fréquences rapides configurables : toutes les `10 min` (zones de livraison), toutes les `20 min` ou `30 min` (stationnement minute devant commerces), ou toutes les `3 h` / `4 h` (migrations pendulaires autour d'une gare).




* Gestion des passages spécifiques : relevé nocturne (`00:30 – 05:30` pour quantifier le parc résidentiel) et coupure méridienne automatique (`12:00 – 14:00`) lorsque le stationnement payant est suspendu.








* **Critères d'acceptation :**
* Le système génère la liste horodatée des passages attendus (`Passage 01 - 06:00`, `Passage 02 - 07:00`...) et calcule la durée maximale autorisée par boucle (ex. `60 min` pour un pas horaire).






### US-05 — Saisie des conditions météorologiques et événements exogènes `[P2 - Extension CERTU]`


* **Enoncé :** En tant que **superviseur d'enquête**, je veux consigner la météo du jour et les incidents urbains ponctuels pour chaque demi-journée ou passage, afin d'contextualiser d'éventuelles anomalies de fréquentation.
* **Spécifications fonctionnelles & règles métier :**
* Codes climatiques normalisés CERTU : `B` (Beau temps), `C` (Couvert), `PL` (Pluie légère), `PF` (Pluie forte), `G` (Gel), `N` (Neige).




* Journal d'événements : travaux de voirie neutralisant un tronçon, manifestation, foire, panne d'horodateurs, contrôle renforcé de la police municipale.








* **Critères d'acceptation :**
* Les conditions météo et événements sont horodatés et visibles sous forme de marqueurs d'annotation sur les courbes de restitution.






### US-06 — Duplication d'une campagne pour évaluation d'impact « Avant / Après » `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chargé d'études**, je veux cloner le fond de carte, l'inventaire des places et les circuits d'une enquête antérieure, afin de réitérer exactement le même protocole 3 à 6 mois après un changement de réglementation ou un réaménagement urbain.




* **Spécifications fonctionnelles & règles métier :**
* Copie intégrale des couches géographiques (`places`, `sections`, `tronçons`, `circuits`) tout en réinitialisant les tables d'observations terrain.
* Conservation d'un lien de filiation (`parent_study_id`) permettant d'activer directement les tableaux de bord comparatifs « Avant / Après ».




* Possibilité d'éditer les places modifiées par les travaux (ex. suppression de 5 places pour création d'une piste cyclable) tout en conservant les identifiants des places inchangées.




* **Critères d'acceptation :**
* La duplication s'effectue en moins de 5 secondes et lie automatiquement la nouvelle campagne à l'étude de référence.






---


## EPIC 2 — Pré-inventaire cartographique, Détection IA & Croquis coté (Volet 1)


### US-07 — Import de fonds de plan et d'orthophotos haute résolution `[P0 - MVP POC]`


* **Enoncé :** En tant que **préparateur d'enquête**, je veux afficher un fond cartographique précis combinant plan cadastral/filaire et vue aérienne haute résolution (orthophoto IGN / satellite), afin de repérer visuellement les marquages au sol et bordures de trottoir.




* **Spécifications fonctionnelles & règles métier :**
* Bascule instantanée entre fond vectoriel clair (OpenStreetMap / Plan IGN), orthophoto aérienne haute résolution (WMTS IGN BD ORTHO 20 cm) et vue hybride.
* Support de l'import d'un raster local géoréférencé (GeoTIFF) ou d'une image de drone pour les secteurs ayant fait l'objet de travaux récents.




* **Critères d'acceptation :**
* Le zoom jusqu'à l'échelle `1:200` permet de distinguer nettement les bandes blanches de délimitation des places et les bateaux d'accès riverains.






### US-08 — Détection automatique par IA des emplacements marqués sur vue aérienne `[P2 - Extension IA]`


* **Enoncé :** En tant que **préparateur d'enquête**, je veux lancer une détection automatique par vision par ordinateur sur la vue aérienne de la zone d'étude, afin de pré-générer les polygones des places de stationnement en créneau, en bataille et en épi.




* **Spécifications fonctionnelles & règles métier :**
* Analyse de la tuile orthophoto par un modèle de segmentation/détection orientée (OBB - Oriented Bounding Boxes).
* Classification automatique de l'angle d'implantation : `Créneau` (longitudinal, parallèle à la voie), `Bataille` (perpendiculaire `90°`), `Épi` (oblique `30°/45°/60°`).




* Attribution d'un score de confiance (`0 à 100 %`) à chaque place détectée.




* **Critères d'acceptation :**
* Le pré-inventaire génère une couche vectorielle éditable distinguant par code couleur les détections à haute confiance (`> 80 %`) et celles nécessitant une validation humaine (`< 80 %`).






### US-09 — Signalement intelligent des zones occultées (canopée et ombres portées) `[P2 - Extension IA]`


* **Enoncé :** En tant que **préparateur d'enquête**, je veux que l'outil identifie et surligne les linéaires de voirie masqués par la canopée des arbres ou l'ombre portée des immeubles sur la vue aérienne, afin de cibler les vérifications physiques sur le terrain.
* **Spécifications fonctionnelles & règles métier :**
* Détection des discontinuités le long des axes de voirie où le marquage au sol est interrompu par un masque végétal ou bâti.
* Création automatique d'une alerte « À vérifier sur place (masque aérien) » rattachée au tronçon concerné.




* **Critères d'acceptation :**
* Les tronçons masqués apparaissent en pointillés orange sur la carte de préparation et sont signalés à l'enquêteur lors du repérage terrain.






### US-10 — Édition cartographique interactive en glisser-déposer `[P0 - MVP POC]`


* **Enoncé :** En tant que **préparateur d'enquête**, je veux ajouter, déplacer, faire pivoter, dupliquer en série ou supprimer des places directement sur la carte, afin de corriger les décalages du pré-inventaire et finaliser le plan de référence.




* **Spécifications fonctionnelles & règles métier :**
* Outil « Dessiner une rangée de places » : l'utilisateur clique au début et à la fin d'une bande de stationnement, choisit l'orientation (créneau, bataille, épi) et le nombre de places (ou le pas de `5,00 m`), et l'outil génère automatiquement les rectangles alignés le long de la bordure.




* Manipulation directe à la souris/tactile : déplacement en glisser-déposer, rotation libre, suppression unitaire ou par sélection multiple.
* Historique `Annuler / Rétablir` (`Ctrl+Z` / `Ctrl+Y`).




* **Critères d'acceptation :**
* Chaque place créée possède une géométrie valide (polygone ou point centroïde géoréférencé en WGS84 / EPSG:4326) et s'affiche immédiatement sur la carte.






### US-11 — Cartographie des sections sans marquage au sol et estimation de capacité `[P0 - MVP POC]`


* **Enoncé :** En tant que **préparateur d'enquête**, je veux tracer une polyligne pour représenter une section de rue où le stationnement est autorisé sans marquage individuel au sol, et définir sa capacité théorique en véhicules, afin d'enquêter exhaustivement les rues résidentielles ou anciennes.




* **Spécifications fonctionnelles & règles métier :**
* Outil « Tracer une section sans marquage » : dessin d'une ligne le long du trottoir.
* Calcul automatique de la longueur linéaire en mètres et suggestion immédiate de la capacité théorique selon le ratio standard CERTU de **`5,00 m` par véhicule** en créneau (arrondi à l'entier inférieur), avec possibilité de surcharge manuelle par l'expert (ex. présence de bateaux pavés ou potelets).








* **Critères d'acceptation :**
* Une section sans marquage est enregistrée comme entité géographique distincte (`type = "section_non_materialisee"`) avec un attribut `capacite_theorique` obligatoire (`> 0`).






### US-12 — Mode « Carnet de terrain » : Croquis coté et vérification dimensionnelle `[P2 - Extension Terrain]`


* **Enoncé :** En tant que **préparateur d'enquête sur le terrain**, je veux ouvrir le plan préparé sur mobile ou tablette pour vérifier physiquement les emplacements et saisir des cotes dimensionnelles (longueur, largeur, distance entre obstacles), afin de valider la fiabilité du fond de plan avant le lancement de l'enquête.




* **Spécifications fonctionnelles & règles métier :**
* Fiche d'annotation par place ou section permettant d'enregistrer des cotes indicatives (ex. longueur `5,00 m`, largeur `2,20 m`).




* Ajout rapide d'éléments de voirie structurants : bateaux pavés (entrées charretières), potelets anti-stationnement, bornes de recharge électrique (IRVE), arceaux vélos.
* Statut de validation par tronçon : `Pré-inventaire aérien` → `Vérifié sur terrain`.




* **Critères d'acceptation :**
* Les cotes saisies sont affichables en superposition sur le plan de détail et exportables dans les attributs SIG.






### US-13 — Qualification réglementaire et tarifaire fine de chaque emplacement `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **préparateur d'enquête**, je veux attribuer une catégorie réglementaire et tarifaire à chaque place ou section (gratuit, payant rotatif, payant mixte résident, zone bleue, livraison, PMR, interdit...), afin de segmenter les analyses d'occupation et de rotation par statut juridique.




* **Spécifications fonctionnelles & règles métier :**
* Nomenclature réglementaire complète alignée sur le guide CERTU :
* *Offre banalisée* : Gratuit libre, Payant rotatif (durée max ex. 1h30 / 2h), Payant longue durée, Payant mixte résidentiel, Zone bleue (disque), Zone matin/après-midi ;




* *Offre réservée / spécifique* : Zone de livraison (`ZL`), Emplacement Taxi (`Tx`), PMR / GIG-GIC, Recharge véhicule électrique (`IRVE`), Autopartage, Deux-roues motorisés (`2RM`), Police / Administration ;




* *Zones interdites* (pour cartographie préventive) : Arrêt de bus, Passage piéton, Bateaux riverains, Trottoir.








* Sélection en masse par lasso ou par tronçon entier pour gagner du temps.




* **Critères d'acceptation :**
* La légende cartographique colore dynamiquement chaque place selon sa réglementation et met à jour les compteurs de capacité par catégorie.






### US-14 — Numérotation séquentielle automatique le long des axes `[P0 - MVP POC]`


* **Enoncé :** En tant que **préparateur d'enquête**, je veux générer automatiquement une numérotation unique et ordonnée (`P01`, `P02`, `P03`... pour les places et `S01`, `S02`... pour les sections) selon le sens de parcours d'une rue, afin d'éviter toute ambiguïté sur le terrain.




* **Spécifications fonctionnelles & règles métier :**
* Paramétrage du préfixe (ex. `P` ou code rue `NAP-01`), du numéro de départ et du pas d'incrémentation (`+1` ou pair/impair selon le côté de la chaussée).
* Réordonnancement automatique par projection linéaire le long de l'axe de la rue ou par ordre de clic manuel.
* Garantie d'unicité de l'identifiant (`place_code`) au sein d'une même campagne.




* **Critères d'acceptation :**
* Chaque place affiche son étiquette (`P01`, `P02`...) directement sur le fond de plan et aucune collision d'identifiant n'est possible.






### US-15 — Import et export de l'inventaire géographique aux formats SIG `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **géomaticien de la collectivité**, je veux importer un inventaire existant de la voirie (GeoJSON, Shapefile, GeoPackage) pour éviter de tout redessiner, et exporter l'inventaire mis à jour après enquête, afin d'assurer l'interopérabilité avec QGIS/ArcGIS.




* **Spécifications fonctionnelles & règles métier :**
* Assistant d'import avec mappage des colonnes attributaires existantes (`id_place`, `reglementation`, `capacite`, `nom_voie`) vers le schéma interne.
* Reprojection automatique vers WGS84 (`EPSG:4326`) à l'import et choix du système de coordonnées à l'export (`EPSG:4326` ou `RGF93 / Lambert-93 EPSG:2154` pour les collectivités françaises).




* **Critères d'acceptation :**
* Un fichier GeoJSON contenant 200 places est importé, affiché sur la carte et prêt à être découpé en circuits en moins de 10 secondes.






---


## EPIC 3 — Découpage en tronçons & Planification des circuits d'enquête (Volet 1)


### US-16 — Découpage de la zone en secteurs homogènes et tronçons numérotés `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chef de projet**, je veux regrouper les places et sections en tronçons de rue numérotés (un tronçon = un côté de rue entre deux intersections, à réglementation homogène) et en sous-secteurs (ex. Hypercentre, Gare, Commerces), afin de structurer le dépouillement spatial.




* **Spécifications fonctionnelles & règles métier :**
* Création d'un tronçon par sélection de places/sections contiguës et attribution automatique du nom de voie (via géocodage inversé OSM/BAN) et du côté (`Pair` / `Impair` / `Terre-plein`).
* Rattachement hiérarchique : `Campagne` → `Secteur` → `Tronçon` → `Place / Section`.




* **Critères d'acceptation :**
* Chaque tronçon calcule automatiquement sa capacité totale et peut être filtré individuellement dans les tableaux de résultats.






### US-17 — Composition interactive des circuits d'enquête et ordonnancement `[P0 - MVP POC]`


* **Enoncé :** En tant que **chef de projet**, je veux composer des circuits de tournée (`Circuit A`, `Circuit B`...) en sélectionnant et ordonnant les places et sections dans l'ordre exact de marche de l'enquêteur, afin de garantir un cheminement fluide et sans demi-tour inutile.




* **Spécifications fonctionnelles & règles métier :**
* Mode « Construction de circuit » : clic successif sur les tronçons ou places individuelles pour tracer la séquence ordonnée (`step_order = 1, 2, 3...`).
* Visualisation du tracé filaire fléché sur la carte (ex. `Circuit A` en vert `P01 → P02 → P03`, `Circuit B` en orange `P04 → P05 → P06`).




* Réorganisation facile par glisser-déposer dans la liste latérale des étapes du circuit ou inversion du sens de parcours d'un tronçon en un clic.




* **Critères d'acceptation :**
* Chaque circuit dispose d'une séquence strictement ordonnée sans doublon, visible sous forme d'itinéraire fléché sur la carte.






### US-18 — Contrôle automatique de la charge horaire et alertes de dimensionnement `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chef de projet**, je veux que la plateforme calcule en temps réel le nombre total de places et la durée estimée de parcours de chaque circuit, et m'alerte en cas de surcharge, afin que chaque boucle tienne impérativement dans le pas horaire (ex. 1 heure).




* **Spécifications fonctionnelles & règles métier :**
* Seuils méthodologiques intégrés :
* *Enquête de rotation à pied* : cible recommandée de **`200 places` par circuit/heure** (plafond max CERTU de `250 véhicules/heure`) ;




* *Enquête Occupation–Respect à pied* (lecture tickets/disques) : plafond de **`120 places/heure`** ;




* *Enquête de rotation à vélo* : plafond de **`400 places/heure`** (si prise de photo/dictée rapide).




* Calcul du temps estimé = `(Distance de marche / Vitesse moyenne) + (Nb places × Temps unitaire de relevé)`.
* Alerte visuelle orange à `85 %` de la capacité horaire et rouge au-delà de `100 %`, suggérant de scinder le circuit en deux.




* **Critères d'acceptation :**
* L'ajout de places à un circuit met à jour instantanément le compteur `Places / Plafond` et le temps estimé de boucle en minutes.






### US-19 — Placement de points d'arrêt et jalons de synchronisation horaire `[P2 - Extension CERTU]`


* **Enoncé :** En tant que **chef de projet**, je veux placer des points d'arrêt horaires sur le tracé d'un circuit (ex. « Point d'attente : ne redémarrer qu'à 10h00 »), afin d'assurer une vitesse de progression régulière et des intervalles constants entre deux passages sur chaque place.




* **Spécifications fonctionnelles & règles métier :**
* Insertion d'un marqueur `Jalon horaire` à un nœud du parcours avec heure cible.
* Sur mobile, affichage d'un compte à rebours lorsque l'enquêteur atteint le point d'arrêt en avance, lui indiquant l'heure exacte de reprise.




* **Critères d'acceptation :**
* Le jalon est visible sur le plan de circuit et déclenche une notification douce sur le smartphone de l'enquêteur.






### US-20 — Paramétrage du mode de déplacement (Piéton vs Vélo) `[P2 - Extension Terrain]`


* **Enoncé :** En tant que **chef de projet**, je veux préciser si un circuit est effectué à pied ou à vélo, afin d'adapter le calcul des temps de trajet et l'ergonomie de l'application mobile.
* **Spécifications fonctionnelles & règles métier :**
* Prise en compte des sens uniques cyclables (double-sens cyclable) pour le mode `Vélo` vs cheminement piéton (traversées possibles) pour le mode `Piéton`.
* Activation automatique du thème d'interface « Haute lisibilité / Commandes XXL » sur le mobile lorsque le circuit est configuré en mode `Vélo`.




* **Critères d'acceptation :**
* Le changement de mode recalcule la durée estimée du circuit et configure le profil d'affichage mobile associé.






### US-21 — Affectation des circuits et déploiement instantané sur smartphone `[P0 - MVP POC]`


* **Enoncé :** En tant que **chef de projet**, je veux attribuer chaque circuit à un enquêteur (ou à un créneau d'enquêteur) et générer un lien d'accès direct ou un QR code, afin que l'enquêteur ouvre son parcours prêt à l'emploi sur son smartphone sans configuration complexe.




* **Spécifications fonctionnelles & règles métier :**
* Génération d'un **QR Code** et d'un **lien court sécurisé** (jeton d'accès temporaire lié à la campagne et au circuit).
* Au scan du QR code sur smartphone, la Progressive Web App (PWA) s'ouvre directement sur l'écran de démarrage du circuit attribué et télécharge le fond de carte et la liste des places en local.




* **Critères d'acceptation :**
* En scannant le QR code depuis un smartphone iOS ou Android, l'enquêteur accède à son circuit (`Circuit A`) en moins de 3 secondes, prêt à démarrer le passage de `06h00`.










---


## EPIC 4 — Application mobile terrain : Guidage & Saisie ultra-rapide (Volet 2 — Priorité Jury)


### US-22 — Architecture Offline-First avec synchronisation résiliente `[P1 - Produit Cœur]`


* **Enoncé :** En tant qu'**enquêteur terrain**, je veux que l'application fonctionne de manière fluide même en l'absence totale de réseau mobile (ruelles étroites, parkings couverts, zones blanches), afin de ne jamais perdre une observation ni subir de latence entre deux places.
* **Spécifications fonctionnelles & règles métier :**
* Stockage local persistant sur le navigateur mobile (`IndexedDB`) incluant la géométrie du circuit, les tuiles cartographiques du périmètre et toutes les observations saisies.
* File d'attente de synchronisation automatique en arrière-plan dès que la connexion 4G/5G/Wi-Fi est disponible, avec pastille d'état (`Synchronisé ✓` / `3 observations en attente locale`).
* Conservation de l'horodatage exact de la saisie terrain (`captured_at`) indépendamment de l'heure d'envoi au serveur (`synced_at`).




* **Critères d'acceptation :**
* En mode Avion activé sur le smartphone, un enquêteur peut réaliser intégralement un passage de 20 places, fermer l'onglet, le rouvrir et retrouver toutes ses données intactes qui se synchronisent dès la désactivation du mode Avion.






### US-23 — Tableau de bord de tournée et sélection du passage horaire `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, je veux visualiser la liste des passages de ma journée (`06h`, `07h`, `08h`...) avec leur statut (`À faire`, `En cours`, `Terminé`) et démarrer le passage courant en un tap, afin de structurer ma journée d'enquête.




* **Spécifications fonctionnelles & règles métier :**
* Sélection automatique par défaut du passage correspondant à l'heure actuelle du téléphone.
* Affichage permanent en bandeau supérieur de l'état de la tournée : `Circuit A · 07 h — Place P03 — 03 / 20`.




* Chronomètre discret indiquant la durée écoulée depuis le début du passage.




* **Critères d'acceptation :**
* L'enquêteur voit clairement combien de places ont été relevées sur le total du circuit et l'heure exacte de début de sa boucle.






### US-24 — Guidage séquentiel automatique place par place avec carte synchronisée `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, je veux que l'écran principal affiche en gros caractères la place courante (`P03`) et bascule automatiquement vers la place suivante (`P04`) dès que j'enregistre mon observation, afin de relever les véhicules en marchant d'une seule main sans manipuler la carte.




* **Spécifications fonctionnelles & règles métier :**
* Interface scindée (Split View ergonomique) :
* *Moitié supérieure (35 %)* : Mini-carte centrée sur la position GPS de l'enquêteur mettant en surbrillance la place active (`P03`) et les 2 places suivantes ;
* *Moitié inférieure (65 %)* : Carte de saisie active de la place courante avec gros boutons accessibles au pouce.




* Avancement automatique (`Auto-advance`) dès validation, accompagné d'un léger retour haptique (vibration) confirmant l'enregistrement.
* Boutons `Précédent (<)` et `Suivant (>)` pour naviguer manuellement si besoin.




* **Critères d'acceptation :**
* La validation d'une observation enregistre l'horodatage précis (`HH:MM:SS`) et affiche la place `n+1` en moins de 150 millisecondes.






### US-25 — Pré-remplissage intelligent inter-passages et validation en 1 geste (`=`) `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lors des passages suivants (`07h`, `08h`...), je veux voir immédiatement le véhicule relevé sur cette même place au passage précédent et pouvoir confirmer qu'il n'a pas bougé en un seul tap, afin de diviser par trois le temps de tournée.




* **Spécifications fonctionnelles & règles métier :**
* Dès le 2ᵉ passage, si la place `P03` était occupée au passage `t-1`, l'interface affiche une carte de suggestion mise en avant : **« Toujours présent ? [Citadine Grise] / [CD-287] »** avec un bouton vert large **`= Même véhicule`**.
* Un tap sur **`= Même véhicule`** copie l'identifiant/empreinte du passage précédent, lie explicitement l'observation à la session de stationnement en cours (`is_same_vehicle = true`) et passe à la place suivante.
* Si la place s'est libérée, un tap sur **`Libre`** clôture la session précédente. Si un nouveau véhicule est arrivé, l'enquêteur déclenche le scan ou la saisie rapide.




* **Critères d'acceptation :**
* Sur un tronçon où 70 % des voitures n'ont pas bougé entre `06h` et `07h`, l'enquêteur relève 20 places en moins de 45 secondes contre plus de 3 minutes sur papier.






### US-26 — Saisie manuelle de secours en 2 gestes (Carrosserie × Couleur) `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lorsque l'utilisation de la caméra est gênée (contre-jour, pluie battante, véhicule collé au pare-chocs), je veux pouvoir enregistrer manuellement un nouveau véhicule en deux pressions rapides sans clavier texte, afin de maintenir ma cadence de marche.
* **Spécifications fonctionnelles & règles métier :**
* **Geste 1 (État)** : Bouton **`Libre`** (vert) ou **`Occupée`** (bleu/orange).
* **Geste 2 (Empreinte rapide si occupée et mode RGPD)** : Grille visuelle de 6 pictogrammes de carrosserie (`Citadine`, `Berline/Break`, `SUV/4x4`, `Utilitaire/Fourgon`, `Monospace/Ludospace`, `Deux-roues/Autre`) + palette de 8 pastilles de couleurs franches (`Blanc`, `Noir`, `Gris/Argent`, `Bleu`, `Rouge`, `Vert`, `Jaune/Orange`, `Marron/Beige`).
* Validation automatique dès sélection du couple `(Carrosserie + Couleur)` ou via le bouton **`Enregistrer`**.




* **Critères d'acceptation :**
* La saisie manuelle complète d'un nouveau véhicule prend moins de 2,5 secondes et ne nécessite aucune frappe au clavier alphanumérique.






### US-27 — Interface ergonomique « Mode Vélo / Mains-libres » `[P2 - Extension Terrain]`


* **Enoncé :** En tant qu'**enquêteur à vélo**, je veux disposer d'une interface à boutons extra-larges et d'une commande vocale locale structurée, afin de relever jusqu'à 400 places par heure en sécurité le long d'un itinéraire cyclable.
* **Spécifications fonctionnelles & règles métier :**
* Boutons occupant toute la largeur de l'écran avec fort contraste extérieur (lisibilité plein soleil).
* Reconnaissance vocale temps réel (Web Speech API) interprétant des commandes courtes : *« Libre »*, *« Même »*, *« Citadine blanche »*, *« Hors case trottoir »*, avec synthèse vocale de confirmation très brève (*« P04, citadine blanche »*).
* **Garantie RGPD** : Aucun flux audio n'est enregistré ni conservé ; seule la transcription structurée JSON est retenue.




* **Critères d'acceptation :**
* L'enquêteur peut enchaîner 10 places consécutives uniquement à la voix ou d'un effleurement du pouce sur support guidon.






### US-28 — Correction immédiate d'une lecture et historique glissant d'annulation `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lorsque l'outil automatique propose une lecture erronée ou que je valide trop vite une place, je veux pouvoir corriger immédiatement la valeur ou revenir sur mes dernières saisies sans interrompre ma tournée.




* **Spécifications fonctionnelles & règles métier :**
* Bouton **`Corriger`** affiché directement à côté du résultat lu (ex. `Fragment lu : CD-287 [Corriger]`) permettant d'éditer l'identifiant, la couleur ou la carrosserie avant validation.




* Bandeau toast discret après chaque validation : *« P03 enregistrée — Annuler »* + tiroir d'historique rapide des **5 dernières places relevées** accessible en un glissement pour rectifier une erreur constatée quelques mètres plus loin.




* **Critères d'acceptation :**
* Toute correction met à jour l'enregistrement existant en conservant son horodatage d'origine et logue un indicateur `was_corrected = true` (utile pour mesurer la précision de l'IA).






### US-29 — Gestion dynamique des décalages de gabarit (2 véhicules sur 1 place / 1 véhicule sur 2 places) `[P1 - Produit Cœur]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lorsqu'un grand utilitaire occupe deux places consécutives ou que deux petites citadines/motos se partagent une grande place, je veux pouvoir fusionner ou scinder temporairement l'emplacement, afin d'éviter tout décalage en cascade dans la numérotation du tronçon.




* **Spécifications fonctionnelles & règles métier :**
* Action **`+ Ajouter un 2ᵉ véhicule sur cette place`** (crée un sous-indice temporaire `P04-B` pour le passage en cours sans altérer l'inventaire structurel).
* Action **`Occupe aussi la place suivante`** (lie `P04` et `P05` au même véhicule et avance automatiquement à `P06`).




* **Critères d'acceptation :**
* L'ajout d'un deuxième véhicule sur `P04` maintient la correspondance exacte entre `P05` et le véhicule réellement garé sur la 5ᵉ place.






### US-30 — Qualification des places neutralisées et véhicules exemptés `[P1 - Produit Cœur]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lorsqu'une place autorisée est temporairement inutilisable (travaux, benne, terrasse, déménagement) ou occupée par un véhicule bénéficiant d'une exemption légale (police, médecin, GIG-GIC), je veux pouvoir le signaler en un tap, afin de ne pas fausser le calcul du taux d'occupation et de respect.




* **Spécifications fonctionnelles & règles métier :**
* Menu d'états spéciaux sur la carte de place : `Neutralisée (Travaux/Autre)` et `Exempté (PMR/Service public)`.
* Une place neutralisée est automatiquement retranchée de la capacité offerte utile pour le passage concerné lors du calcul des ratios CERTU.








* **Critères d'acceptation :**
* Une place marquée `Neutralisée` apparaît en gris hachuré dans la grille de rotation et n'est pas comptabilisée comme vacante ni en infraction.






### US-31 — Distinction entre arrêt momentané et stationnement effectif `[P2 - Extension CERTU]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lorsqu'un véhicule est immobilisé sur une place avec son conducteur au volant ou en cours de manœuvre (dépose-minute, entrée/sortie de créneau), je veux pouvoir le qualifier comme `Arrêt / Manœuvre` plutôt que `Stationné`, afin de respecter la définition juridique du Code de la route et du guide CERTU.




* **Spécifications fonctionnelles & règles métier :**
* Option rapide `En manœuvre / Arrêt conducteur` sur la fiche de place, traitée analytiquement comme une place en transition (rotation active).




* **Critères d'acceptation :**
* L'observation est enregistrée avec `status = "arret_manoeuvre"` et distinguée du stationnement immobile dans les statistiques.






### US-32 — Saisie adaptée sur section sans marquage au sol `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lorsque mon circuit m'amène devant une section sans marquage au sol (ex. `S01 — Rue des Lilas, capacité estimée : 6 places`), je veux disposer d'une interface de comptage et d'identification en liste, afin de relever tous les véhicules garés le long du linéaire.




* **Spécifications fonctionnelles & règles métier :**
* Affichage de la capacité de référence (`Ex. 6 places estimées`) et du compteur en cours (`4 / 6`).
* Bouton **`+ Véhicule sur la section`** permettant de scanner ou saisir chaque véhicule présent dans l'ordre du cheminement, et bouton **`Section vide (0)`** si aucun véhicule n'est présent.
* Si le nombre de véhicules saisis dépasse la capacité théorique (ex. `7 / 6` grâce à de petits gabarits), l'outil accepte la saisie et signale un taux d'occupation `> 100 %`.




* **Critères d'acceptation :**
* Tous les véhicules relevés sur `S01` sont rattachés à `id_section = "S01"` avec leur ordre séquentiel et leur identifiant/empreinte.






---


## EPIC 5 — Identification visuelle IA, Saisie hybride & Conformité RGPD native


### US-33 — Mode d'identification configurable par campagne (Empreinte visuelle RGPD vs Fragment de plaque) `[P0 - MVP POC]`


* **Enoncé :** En tant que **responsable d'étude**, je veux pouvoir choisir lors de la création d'une campagne entre le mode **100 % Anonyme (Empreinte visuelle IA : modèle + couleur + position)** et le mode **Fragment de plaque partiel (3 ou 4 caractères max)**, afin d'adapter l'outil à la doctrine juridique et RGPD de chaque collectivité.




* **Spécifications fonctionnelles & règles métier :**
* Mode 1 (`RGPD_VISUAL_ONLY` — recommandé par défaut) : désactive complètement toute lecture OCR de plaque ; l'identification repose sur l'empreinte visuelle couplée à la géolocalisation précise de la place.
* Mode 2 (`PARTIAL_PLATE_FRAGMENT` — conforme au brief Hack'in Var) : autorise la capture d'un fragment non-identifiant seul (ex. les 3 chiffres `287` ou `CD-287`) via caméra ou dictée, avec masquage automatique des autres caractères.




* Mode 3 (`HYBRID`) : combine l'empreinte visuelle IA et le fragment partiel pour maximiser la précision du rapprochement multi-passages.




* **Critères d'acceptation :**
* Le choix du mode verrouille les règles de traitement côté client (mobile) : en mode `RGPD_VISUAL_ONLY`, aucun module OCR de plaque n'est chargé.






### US-34 — Extraction IA en temps réel de l'empreinte visuelle non nominative `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lorsque je pointe la caméra de mon smartphone vers un véhicule garé, je veux que l'IA identifie instantanément sa catégorie de carrosserie, sa couleur dominante et son modèle approximatif, afin de créer une signature visuelle sans relever la plaque d'immatriculation.
* **Spécifications fonctionnelles & règles métier :**
* Pipeline de vision (inférence locale Edge WebGPU/ONNX ou appel API multimodal léger avec prompt JSON strict) renvoyant uniquement :
```json
{
  "categorie": "Citadine",
  "modele_approx": "Renault Clio / Peugeot 208",
  "couleur": "Gris",
  "confiance": 0.93
}


```




* Affichage d'un cadre de visée sur le smartphone avec retour visuel instantané (`< 1,2 s`) et jauge de confiance.




* **Critères d'acceptation :**
* L'objet JSON extrait ne contient aucun texte alphanumérique issu de la plaque d'immatriculation ni aucune donnée biométrique.






### US-35 — Traitement éphémère en mémoire vive et destruction immédiate des images brutes `[P0 - MVP POC]`


* **Enoncé :** En tant que **Délégué à la Protection des Données (DPO)** de la collectivité, je veux que chaque image capturée par la caméra du smartphone soit analysée en mémoire vive (RAM) puis immédiatement purgée dès l'extraction des attributs JSON, sans jamais être écrite dans la galerie du téléphone ni envoyée vers un stockage cloud, afin de garantir une conformité RGPD native (Privacy-by-Design).
* **Spécifications fonctionnelles & règles métier :**
* Capture via flux vidéo `MediaStream` (`canvas` en mémoire) sans création de fichier image sur le système de fichiers du mobile.
* Si un appel API externe est utilisé pour l'inférence, un pré-traitement local applique un floutage gaussien irréversible sur la zone de plaque détectée et les visages éventuels avant transmission HTTPS éphémère (`zero-data-retention`).
* Libération explicite du buffer mémoire (`canvas = null`) immédiatement après réception de la réponse JSON.




* **Critères d'acceptation :**
* Aucun fichier `.jpg`/`.png` n'est présent dans le stockage local du téléphone ni dans les buckets/bases de données du serveur après une tournée complète.






### US-36 — Lecture assistée de fragment de plaque avec troncature obligatoire `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain** (dans le cadre d'une enquête utilisant le protocole à fragment de plaque), je veux pouvoir capturer le fragment d'immatriculation par visée caméra ou dictée vocale sans avoir à le taper au clavier, avec troncature automatique des caractères excédentaires, afin de gagner du temps tout en respectant la minimisation des données.




* **Spécifications fonctionnelles & règles métier :**
* Visée caméra : reconnaissance optique locale ciblant la plaque et ne conservant en mémoire qu'un fragment configuré (ex. les 3 chiffres centraux `287` ou les 4 premiers caractères `CD-28`), en rejetant immédiatement la plaque complète.




* Dictée vocale : saisie à la voix (ex. *« C D 2 8 7 »*) transcrite et formatée automatiquement en `CD-287`.




* **Critères d'acceptation :**
* Le système refuse techniquement d'enregistrer une plaque française complète au format `AA-123-BB` (7 caractères) et tronque automatiquement selon la règle définie.






### US-37 — Signalement « Plaque / Véhicule illisible » `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lorsqu'un véhicule présent sur une place a sa plaque illisible (boue, choc, bâche, véhicule garé trop près d'un mur) ou n'est pas identifiable visuellement (obscurité totale), je veux pouvoir appuyer sur un bouton dédié **`Plaque illisible`** tout en marquant la place **`Occupée`**, afin de préserver la justesse du taux d'occupation sans bloquer ma progression.




* **Spécifications fonctionnelles & règles métier :**
* Bouton **`Plaque illisible`** directement accessible sur l'écran de saisie de la place.




* Enregistre `status = "occupée"` et `vehicle_identifier = "ILLISIBLE"` (tout en permettant d'ajouter optionnellement la couleur ou le type de véhicule pour aider au rapprochement).




* **Critères d'acceptation :**
* La place est comptabilisée dans le numérateur du taux d'occupation (`Occupées`) mais exclue du calcul de durée individuelle si aucun rapprochement inter-passage n'est possible.






### US-38 — Badge numérique d'ordre de mission et notice d'information RGPD embarquée `[P1 - Produit Cœur]`


* **Enoncé :** En tant qu'**enquêteur terrain**, je veux pouvoir afficher en un tap depuis mon application un écran officiel présentant l'ordre de mission de la collectivité et une explication claire de la démarche RGPD (« Aucune plaque enregistrée, aucune photo conservée »), afin de rassurer immédiatement les riverains ou commerçants qui m'interpellent dans la rue.
* **Spécifications fonctionnelles & règles métier :**
* Écran accessible depuis l'icône bouclier en en-tête de l'application mobile.
* Contient : logo de la collectivité / de l'agence d'urbanisme (ex. AUDAT.VAR), intitulé officiel de l'enquête, dates de validité, contact du service mobilité de la mairie, et schéma pédagogique expliquant que seules des statistiques anonymes de rotation sont produites.




* **Critères d'acceptation :**
* L'écran s'affiche instantanément même hors-ligne et présente les mentions légales d'information du public (Article 13 du RGPD).






### US-39 — Journal d'audit technique et attestation de conformité RGPD `[P2 - Extension Observatoire]`


* **Enoncé :** En tant que **DPO de la collectivité**, je veux pouvoir télécharger un rapport d'audit technique attestant de la minimisation des données et de l'absence de collecte de données à caractère personnel, afin d'alimenter le registre des traitements de la mairie.
* **Spécifications fonctionnelles & règles métier :**
* Vérification automatisée du schéma de données de la campagne (absence de champs `plaque_complete`, `image_url`, `vin`, `proprietaire`).
* Export d'une fiche de conformité prête à intégrer au registre RGPD de la collectivité.




* **Critères d'acceptation :**
* Le document PDF généré liste les mesures techniques de protection (éphémérité mémoire, absence de stockage image, agrégation statistique) et certifie l'intégrité du jeu de données.






---


## EPIC 6 — Relevé du stationnement hors-case, illicite & Zones de livraison


### US-40 — Bouton flottant permanent « + Hors-case » avec rattachement au tronçon `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, je veux pouvoir signaler à tout moment un véhicule stationné en dehors des emplacements autorisés via un bouton flottant **`+ Hors-case`**, avec capture automatique de ma position GPS et rattachement à la section de rue en cours, afin de quantifier le stationnement illicite ou gênant.




* **Spécifications fonctionnelles & règles métier :**
* Bouton rouge flottant **`+ Hors-case`** visible en permanence sur l'écran de collecte.




* Au clic : capture des coordonnées GPS précises du smartphone (`lat`, `lng`, `accuracy`), identification automatique du tronçon/section géométriquement le plus proche (`ST_DWithin`), et ouverture d'une modale rapide.
* Saisie facultative d'un identifiant (empreinte visuelle ou fragment de plaque) pour savoir si le véhicule hors-case reste toute la journée (ex. résident entre midi et deux) ou ne fait qu'un arrêt de 5 minutes.








* **Critères d'acceptation :**
* L'observation hors-case est enregistrée avec `is_off_spot = true`, `section_id` rattaché et ses propres coordonnées GPS permettant de l'afficher sur la carte.










### US-41 — Reprise exacte du circuit après validation d'un relevé hors-case `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**enquêteur terrain**, immédiatement après avoir enregistré un véhicule hors-case, je veux revenir automatiquement sur l'écran de la place exacte où je m'étais arrêté dans mon circuit, afin de ne jamais perdre le fil de ma tournée ni sauter une place.




* **Spécifications fonctionnelles & règles métier :**
* Mise en pause du pointeur de progression (`current_place_index`) à l'ouverture de la modale `+ Hors-case`.
* Fermeture automatique de la modale dès validation et restauration intacte de l'état de la place courante (`P03`).




* **Critères d'acceptation :**
* Si l'enquêteur était sur `P03`, ajoute un véhicule hors-case puis valide, l'écran affiche toujours `P03` prête à être relevée.






### US-42 — Typologie normalisée des infractions de stationnement interdit `[P1 - Produit Cœur]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lors d'un relevé hors-case, je veux qualifier en un tap la nature de l'infraction (sur trottoir, à cheval sur trottoir, double file, passage piéton, piste cyclable, arrêt de bus, zone livraison), afin d'objectiver les conflits d'usage et les mises en danger des piétons.




* **Spécifications fonctionnelles & règles métier :**
* Sélecteur par icônes reprenant les codes CERTU :
* `t` : Sur trottoir (entrave piétons/poussettes/PMR) ;




* `ct` : À cheval sur trottoir ;




* `df` : Double file (gêne circulation/bus) ;




* `pp` : Passage piéton / abords immédiats ;
* `pc` : Piste ou bande cyclable ;
* `ab` : Arrêt de bus ;




* `zl` : Zone de livraison occupée illicitement ;




* `au` : Autre stationnement interdit matérialisé.












* **Critères d'acceptation :**
* Chaque relevé hors-case porte un code d'infraction exploitable dans les graphiques de répartition et les cartes de points noirs.






### US-43 — Relevé rapide du côté opposé interdit dans les rues unilatérales `[P2 - Extension CERTU]`


* **Enoncé :** En tant qu'**enquêteur terrain**, lorsque je parcours une rue à stationnement autorisé d'un seul côté, je veux pouvoir signaler d'un geste les véhicules stationnés en infraction sur le trottoir d'en face sans avoir à traverser la chaussée.




* **Spécifications fonctionnelles & règles métier :**
* Case à cocher / bascule `Côté opposé de la rue` dans la modale `+ Hors-case`, qui déporte automatiquement le point GPS de la largeur de la chaussée (`~7 m`) sur la carte de restitution.








* **Critères d'acceptation :**
* Les infractions du côté opposé sont comptabilisées séparément conformément aux grilles CERTU.










### US-44 — Module d'enquête « Occupation–Respect » (Tickets, Disques & Verbalisation) `[P2 - Extension CERTU]`


* **Enoncé :** En tant qu'**enquêteur terrain** (lors d'une campagne de type Occupation–Respect), je veux relever pour chaque véhicule sur place réglementée la validité de son titre (ticket/disque en règle, dépassement `< 10 min`, dépassement `> 10 min`, absence de titre, macaron résident) et la présence éventuelle d'un avis de contravention (PV/FPS), afin de mesurer l'efficacité du contrôle.




* **Spécifications fonctionnelles & règles métier :**
* Boutons de statut conformes aux indices CERTU (`b` à `j`) :
* `En règle` (ticket/disque valide ou résident autorisé) ;




* `Tolérance < 10 min` (comptabilisé comme en règle dans le calcul du taux de respect CERTU) ;




* `Dépassement > 10 min` (avec ou sans PV) ;




* `Non payé / Sans disque` (avec ou sans PV).












* **Critères d'acceptation :**
* La plateforme calcule automatiquement le *taux de respect au sens large* et le *taux de répression apparent* selon les formules normalisées CERTU.










### US-45 — Module dédié « Fonctionnement des zones de livraison » `[P2 - Extension CERTU]`


* **Enoncé :** En tant qu'**enquêteur terrain**, sur un tronçon de livraison (avec un pas de passage de 10 minutes), je veux relever le type de véhicule (fourgonnette, poids lourd, véhicule particulier) et indiquer si une opération de manutention est visible, afin d'identifier les détournements d'usage.




* **Spécifications fonctionnelles & règles métier :**
* Toggle binaire **`Manutention constatée (Oui / Non)`** + typologie véhicule (`Fourgonnette`, `Camion/PL`, `Véhicule particulier`, `2 roues`).




* Compteur rapide des véhicules en double-file observés dans un rayon de `50 m` autour de la zone de livraison.








* **Critères d'acceptation :**
* Le tableau de bord distingue le taux d'utilisation légitime (livraison effective) du taux de stationnement abusif (voitures ventouses sur aire de livraison).










---


## EPIC 7 — Base de données géoréférencée, Rapprochement & Grille Occupation-Rotation (Volet 2)


### US-46 — Modèle de données spatio-temporel atomique des observations `[P0 - MVP POC]`


* **Enoncé :** En tant que **système backend**, je veux enregistrer chaque observation terrain sous forme d'un enregistrement géoréférencé structuré liant le circuit, le passage, l'horodatage, l'identifiant de la place/section et l'état relevé, afin de garantir l'intégrité relationnelle entre le terrain et la carte.




* **Spécifications fonctionnelles & règles métier :**
* Schéma relationnel PostGIS :
* `campaign_id`, `circuit_id`, `pass_number` (ex. `1, 2, 3`), `pass_hour` (ex. `07:00`), `observed_at` (timestamp ISO8601 exact, ex. `2026-11-05T07:04:12Z`) ;
* `spot_id` (FK vers `places` ou `sections`, nullable uniquement si hors-case non rattaché), `section_id` (FK vers `sections` pour le rattachement des hors-case) ;
* `status` (`libre`, `occupée`, `hors_case`, `neutralisée`, `exempté`) ;
* `vehicle_sig` (objet JSON `{type, couleur, modele}` et/ou `plate_fragment`, ou `"ILLISIBLE"`) ;
* `geom` (Point PostGIS `EPSG:4326` hérité de la place ou capturé par GPS pour le hors-case).








* **Critères d'acceptation :**
* Toute observation enregistrée est immédiatement requêtable spatialement et jointe à sa géométrie d'emplacement.






### US-47 — Algorithme de rapprochement multi-passages (Déterministe & Probabiliste) `[P0 - MVP POC]`


* **Enoncé :** En tant que **moteur d'analyse**, je veux comparer automatiquement les observations consécutives d'une même place (`t` et `t+1`) afin de déterminer s'il s'agit du même véhicule resté en place (`=`) ou d'une rotation (départ suivi d'une nouvelle arrivée), et ainsi calculer la durée exacte de chaque stationnement.




* **Spécifications fonctionnelles & règles métier :**
* **Règle 1 (Validation explicite enquêteur)** : Si l'enquêteur a appuyé sur `= Même véhicule` au passage `t+1`, le chaînage est confirmé à `100 %`.
* **Règle 2 (Appariement sur fragment de plaque)** : Si `plate_fragment(t) == plate_fragment(t+1)` (et `!= "ILLISIBLE"`), chaînage automatique de la session de stationnement.




* **Règle 3 (Appariement probabiliste sur empreinte visuelle RGPD)** : Calcul d'un score de similarité entre `t` et `t+1` sur la même place : `Score = 0.45 * Match(Catégorie) + 0.35 * Match(Couleur) + 0.20 * Match(Modèle)`. Si `Score >= 0.80`, les deux observations sont fusionnées en un même épisode de stationnement (`parking_session_id`).
* **Règle 4 (Véhicule illisible)** : Un véhicule `ILLISIBLE` au passage `t` entouré du même véhicule identifié à `t-1` et `t+1` sur la même place est rattaché par continuité ; sinon il est comptabilisé comme une session unitaire de durée égale à 1 pas de temps.




* **Critères d'acceptation :**
* À taux d'occupation constant (ex. 15/20 places occupées à `07h` et `08h`), l'algorithme distingue fidèlement une rue où 15 voitures sont restées (0 rotation) d'une rue où 10 voitures ont été remplacées (10 rotations).










### US-48 — Console de résolution des cas ambigus de remplacement `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chargé d'études**, je veux pouvoir visualiser les rares cas ambigus détectés par l'algorithme (ex. une citadine blanche observée à `08h` puis une autre citadine blanche à `11h` après un trou, ou un score de similarité entre `0,60` et `0,79`), afin de valider ou scinder manuellement l'épisode de stationnement.
* **Spécifications fonctionnelles & règles métier :**
* File d'alerte « Ambiguïtés de rapprochement » triée par indice d'incertitude.
* Action en un clic : `Fusionner (Même véhicule)` ou `Séparer (Nouveau véhicule)`.




* **Critères d'acceptation :**
* La modification d'un rapprochement recalcule instantanément les durées moyennes et les graphiques de rotation du tronçon.






### US-49 — Détection des véhicules récurrents multi-passages dans le quartier `[P2 - Extension Analytique]`


* **Enoncé :** En tant que **chargé d'études**, je veux repérer lorsqu'un même véhicule (identifié par son fragment ou une empreinte visuelle distinctive) quitte sa place le matin (`07h`) et revient se garer dans le même secteur entre midi et deux ou le soir (`19h`), afin d'identifier les comportements des résidents pendulaires.
* **Spécifications fonctionnelles & règles métier :**
* Recherche de correspondances intra-secteur sur les observations de début de journée (`06h–08h`) et fin de journée (`18h–20h`).
* Marquage du profil comportemental `Résident pendulaire` (absent en journée, présent nuit/soirée) par opposition au `Résident ventouse` (immobile 24h/24) et à l'`Actif pendulaire` (présent uniquement `08h–18h`).








* **Critères d'acceptation :**
* Le système segmente automatiquement les résidents en « immobiles journée » et « pendulaires domicile-travail ».






### US-50 — Reconstitution automatique de la grille matricielle Occupation–Rotation `[P0 - MVP POC]`


* **Enoncé :** En tant que **chargé d'études**, je veux consulter et exporter la grille standardisée Occupation–Rotation (places/sections en lignes, passages horaires en colonnes), avec les sous-totaux automatiques par passage, afin de retrouver immédiatement le format de référence des bureaux d'études.




* **Spécifications fonctionnelles & règles métier :**
* Structure matricielle exacte conforme au brief Hack'in Var et au guide CERTU :
* Colonnes : `Place / Section`, `Réglementation`, `06 h`, `07 h`, `08 h` ... `20 h` ;




* Cellules : `Libre` (ou `X`), Identifiant/Empreinte lors de l'arrivée (ex. `AB-123` ou `Citadine Grise`), symbole de maintien `=` lors des passages suivants où le véhicule reste présent, ou nouvel identifiant en cas de changement ;




* Lignes de synthèse en pied de tableau pour chaque colonne horaire : **`Occupées`** (`ex. 2 / 3` + taux `%`) et **`Hors case`** (`ex. 0`, `0`, `1`).








* Mise en évidence visuelle (surlignage doux) chaque fois qu'un véhicule change sur une place d'un passage à l'autre.








* **Critères d'acceptation :**
* La grille s'affiche en temps réel dès la fin d'un passage et permet de visualiser immédiatement sur la ligne `P01` le passage de `AB-123` (`06h`, `07h`) à `EF-456` (`08h`).










### US-51 — Conversion des présences en volume `places × heures` `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **système d'analyse**, je veux calculer l'occupation cumulée de chaque véhicule et de chaque tronçon en unité normalisée `places × heures` en tenant compte de l'intervalle réel entre deux passages, afin d'appliquer rigoureusement les formules du guide CERTU.




* **Spécifications fonctionnelles & règles métier :**
* Si le pas de passage est de `1 heure`, un véhicule vu `k` fois consécutives génère une occupation de `k places × heures`.




* Si le pas de passage est de `Δt` minutes (ex. `20 min = 0,33 h`), chaque observation vaut `Δt / 60 places × heures`.




* **Critères d'acceptation :**
* Les totaux `places × heures` sont calculés par place, par tronçon, par réglementation et par catégorie d'usager.






### US-52 — Segmentation automatique des stationnements en 6 classes de durée `[P0 - MVP POC]`


* **Enoncé :** En tant que **chargé d'études**, je veux que la plateforme classe automatiquement chaque épisode de stationnement dans les 6 tranches de durée opérationnelles définies dans le cahier des charges, afin d'analyser finement la structure des usagers de la rue.




* **Spécifications fonctionnelles & règles métier :**
* Les **6 classes de durée** obligatoires :
1. *Très courtes durées* : `00:00 – 01:00` (achats rapides, dépose, boulangerie) ;




2. *Courtes durées* : `01:00 – 02:00` (visiteurs commerces, rendez-vous) ;




3. *Moyennes durées* : `02:00 – 04:00` (loisirs, restaurant, démarches) ;




4. *Longues durées* : `04:00 – 08:00` (actifs demi-journée / journée) ;




5. *Très longues durées* : `08:00 – 13:00` (actifs journée complète / pendulaires) ;




6. *Ventouses* : véhicules présents en continu sur la quasi-totalité de l'amplitude d'enquête (immobiles toute la journée).








* Calcul parallèle des flux horaires d'**`Entrées`** (nouveaux véhicules apparus au passage `t`) et de **`Sorties`** (véhicules présents à `t-1` et partis à `t`).








* **Critères d'acceptation :**
* Chaque stationnement est affecté à une unique classe de durée et les totaux horaires d'entrées/sorties sont équilibrés (`Occupation(t) = Occupation(t-1) + Entrées(t) - Sorties(t)`).






### US-53 — Export CSV normalisé compatible SIG et Pack GeoJSON relationnel `[P0 - MVP POC]`


* **Enoncé :** En tant que **géomaticien ou chargé d'études**, je veux exporter les observations terrain au format CSV structuré conservant le lien exact avec la couche géographique des places et sections, ainsi que le fichier GeoJSON associé, afin de cartographier les relevés dans QGIS.




* **Spécifications fonctionnelles & règles métier :**
* Format CSV standardisé (séparateur `;`, encodage UTF-8 avec BOM pour ouverture directe dans Excel et QGIS) incluant les colonnes : `circuit;heure_passage;id_place_ou_section;etat;identifiant_vehicule;hors_case;type_infraction;latitude;longitude` (ex. `A;07:04;P03;occupée;CD-287;0;;43.1245;5.9281`).




* Clé étrangère `id_place_ou_section` rigoureusement identique au champ `id` de la couche vectorielle `places_sections.geojson` téléchargeable dans le même zip.




* **Critères d'acceptation :**
* L'import du CSV et du GeoJSON dans QGIS permet d'exécuter une jointure attributaire sur `id_place_ou_section` avec `100 %` de correspondance, y compris pour les véhicules hors-case rattachés à leur section.










---


## EPIC 8 — Dataviz décisionnelle, Ratios CERTU & Aide à la décision publique


### US-54 — Graphique empilé des durées et flux au fil de la journée (8 strates) `[P0 - MVP POC]`


* **Enoncé :** En tant que **décideur ou élu**, je veux visualiser le graphique empilé heure par heure (de `06:00` à `20:00`) représentant le nombre de véhicules par classe de durée, les entrées/sorties, la ligne de capacité autorisée et la courbe d'occupation moyenne, afin de comprendre d'un seul coup d'œil comment la rue est utilisée.




* **Spécifications fonctionnelles & règles métier :**
* Reproduction interactive fidèle du graphique de référence du cahier des charges :
* Axe X : créneaux horaires (`06:00` à `19:00`/`20:00`) ;




* Axe Y gauche : nombre de véhicules ; Axe Y droit : pourcentage de la capacité (`0 %` à `100 %`) ;




* Empilement de bas en haut : `Ventouses` (violet/bleu foncé), `Très longues durées 08:00-13:00` (rouge/orange), `Longues durées 04:00-08:00` (jaune/ocre), `Moyennes durées 02:00-04:00` (vert clair), `Courtes durées 01:00-02:00` (vert moyen), `Très courtes durées 00:00-01:00` (vert foncé), surmontés des barres d'`Entrées` et `Sorties` ;




* Courbes superposées : ligne horizontale continue **`Capacité`** (`100 %`) et ligne pointillée **`Occupation moyenne`**.








* Filtres dynamiques par secteur, tronçon, circuit ou type de réglementation, et infobulle détaillée au survol de chaque barre.




* **Critères d'acceptation :**
* Le graphique se génère automatiquement à partir des données de la base et permet d'exporter l'image en PNG/SVG haute définition.






### US-55 — Carte interactive choroplèthe des tensions et points noirs hors-case `[P0 - MVP POC]`


* **Enoncé :** En tant qu'**urbaniste ou technicien voirie**, je veux visualiser sur une carte interactive chaque place et tronçon coloré selon son taux d'occupation ou sa durée moyenne de stationnement, ainsi que la localisation précise de chaque véhicule hors-case, afin de localiser les tensions spatiales.




* **Spécifications fonctionnelles & règles métier :**
* Curseur temporel (« Time Slider » de `06h` à `20h` + vue agrégée journée) permettant d'observer la vague de saturation heure par heure.
* Symbologie paramétrable : colorisation par `Taux d'occupation` (vert `< 80 %`, orange `80–95 %`, rouge `> 95 %`), par `Durée moyenne` (identification des rues bloquées par les longues durées), et marqueurs géolocalisés distincts pour les véhicules `Hors-case`.








* **Critères d'acceptation :**
* Cliquer sur une place ou un point hors-case ouvre une fiche récapitulant l'historique complet de ses états sur tous les passages de la journée.






### US-56 — Calculateur automatique des ratios standardisés CERTU `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chargé d'études**, je veux que la plateforme calcule et interprète automatiquement l'ensemble des ratios normalisés du guide CERTU, afin de disposer d'indicateurs robustes et comparables à l'échelle nationale.




* **Spécifications fonctionnelles & règles métier :**
* Calcul automatique avec seuils d'interprétation intégrés :
1. **Taux d'occupation** = VéhiculessurplacesautoriséesPlacesautoriséesoffertes (seuils : 0,80 fluide, 0,90 satisfaisant, 0,95 saturation) ;




2. **Taux de congestion** = Totalvéhicules(autorisés+interdits)Placesautoriséesoffertes(horsréservées) (seuil critique 1,10 à 1,30) ;




3. **Taux de rotation** (entre `9h` et `19h`) = NombredevéhiculesdistinctsrelevéssurplacesautoriséesNombredeplacesautorisées (références CERTU : 2 en zone gratuite saturée, <3 en payant mixte, 4 à 6 en payant rotatif) ;




4. **Durée moyenne de stationnement** = Occupationtotale(placesheures)Nombredevéhiculesdistincts ;




5. **Part des résidents** = OccupationdesrésidentsOccupationtotale ;




6. **Taux de vacance** = 1-Tauxd'occupation ;




7. **Taux de respect & Taux de répression apparent** (si enquête Occupation–Respect activée).












* **Critères d'acceptation :**
* Chaque ratio est affiché avec sa formule, sa valeur calculée et une pastille de diagnostic automatique (ex. *« Rotation : 1,8 — Sous-rotation critique pour une rue commerçante »*).






### US-57 — Diagnostic automatique « Voitures-ventouses » et conflits d'usage `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **manager de centre-ville ou élu**, je veux isoler automatiquement les tronçons commerçants où plus de `30 %` des places sont immobilisées toute la journée par des voitures-ventouses (actifs/commerçants), afin d'objectiver le manque d'accessibilité des commerces.




* **Spécifications fonctionnelles & règles métier :**
* Croisement des tronçons classés à forte densité commerciale (`D` ou `E`) avec la part des stationnements `> 8 h` et `Ventouses`.




* Calcul de l'opportunité commerciale perdue : estimation du nombre de clients supplémentaires qui pourraient stationner si ces places ventouses passaient à une rotation standard de `6 véhicules/jour`.




* **Critères d'acceptation :**
* Le tableau de bord met en exergue le « Top 5 des tronçons les plus pénalisés par les voitures-ventouses » avec les chiffres clés prêts à présenter aux associations de commerçants.






### US-58 — Comparateur pédagogique « Même occupation / Rotation opposée » `[P1 - Produit Cœur]`


* **Enoncé :** En tant qu'**élu ou chargé d'études**, je veux pouvoir sélectionner deux rues ou deux tronçons affichant un taux d'occupation similaire (ex. `95 %` à midi) et les afficher côte à côte avec leurs courbes de rotation, afin d'illustrer visuellement pourquoi une rue pleine n'a pas toujours besoin de plus de places mais d'une meilleure rotation.




* **Spécifications fonctionnelles & règles métier :**
* Vue comparative « Split-Screen » : à gauche une rue saturée par les ventouses (taux d'occupation `95 %`, rotation `1,4`), à droite une rue commerçante dynamique (taux d'occupation `95 %`, rotation `5,8`).




* Mise en regard des frises temporelles de chaque place (`AB-123` toute la journée vs succession rapide de 6 véhicules).




* **Critères d'acceptation :**
* La vue comparative permet de démontrer en 10 secondes la différence fondamentale entre *occupation* et *rotation*.










### US-59 — Simulateur d'impact d'une mesure de régulation (Zone bleue / Payant rotatif) `[P2 - Extension Décision]`


* **Enoncé :** En tant que **technicien mobilité**, je veux simuler sur un tronçon saturé l'impact du passage d'un stationnement gratuit à une zone bleue (`1h30`) ou un stationnement payant rotatif, afin d'estimer le gain quotidien en places disponibles pour les visiteurs.




* **Spécifications fonctionnelles & règles métier :**
* Paramètres ajustables : capacité du tronçon, taux de rotation observé actuel (ex. `2,0`), taux de rotation cible après régulation (ex. `4,5` à `5,5` selon les références CERTU), part estimée de report des ventouses vers un parking relais ou périphérique situé à `300–400 m`.




* Calcul du nombre additionnel de véhicules visiteurs accueillis par jour sur le même espace public (`20 m²`).




* **Critères d'acceptation :**
* Le simulateur affiche un bilan comparatif clair (`Avant : 40 véhicules/jour` → `Après : 100 véhicules/jour, soit +60 clients potentiels`).






### US-60 — Tableau de bord comparatif « Avant / Après » aménagement et effets de report `[P1 - Produit Cœur]`


* **Enoncé :** En tant qu'**élu ou urbaniste**, je veux comparer les indicateurs d'un quartier mesurés avant et après une nouvelle règle de stationnement ou un partage de la voirie (piétonnisation, piste cyclable), en incluant les rues voisines pour détecter d'éventuels effets de report, afin d'évaluer objectivement la politique publique.




* **Spécifications fonctionnelles & règles métier :**
* Superposition des courbes d'occupation, de rotation et de stationnement hors-case entre l'enquête `T0` et l'enquête `T1`.




* Distinction visuelle entre le *périmètre modifié* (cœur d'intervention) et la *couronne tampon* (rues adjacentes à `250 m`) pour vérifier si les voitures-ventouses se sont simplement décalées de deux rues.








* **Critères d'acceptation :**
* Le tableau de bord affiche les deltas en points de pourcentage (`Δ Occupation`, `Δ Rotation`, `Δ Hors-case`) par zone centrale et zone périphérique.






---


## EPIC 9 — Enquêtes complémentaires du référentiel CERTU


### US-61 — Recensement cartographique des places privées hors-voirie `[P2 - Extension CERTU]`


* **Enoncé :** En tant que **chargé d'études**, je veux recenser sur la carte les accès aux parkings privés hors-voirie (bateaux pavés donnant sur cours privées, garages sous immeubles, entrepôts) avec leur capacité et leur taux de vacance, afin d'évaluer l'équilibre global offre/demande d'un quartier.




* **Spécifications fonctionnelles & règles métier :**
* Fiche CERTU hors-voirie : nature (`C` Cour, `P` Parc sous immeuble, `E` Entrepôt), affectation (`L` Logement, `B` Bureau, `A` Activité), capacité totale, places vides inutilisées, places louées à l'extérieur, coordonnées du syndic/gardien.




* Calcul automatique de la *densité de places hors-voirie à l'hectare* (référence centre-ville : `~30 places/ha`).








* **Critères d'acceptation :**
* L'offre privée est agrégée avec l'offre sur voirie dans le bilan global de stationnement du secteur.










### US-62 — Inventaire des parcs publics et garages commerciaux `[P2 - Extension CERTU]`


* **Enoncé :** En tant que **chargé d'études**, je veux enregistrer les parcs de stationnement en ouvrage (souterrains, silos, enclos) et garages commerciaux du secteur avec leurs grilles tarifaires et taux d'occupation, afin d'analyser la cohérence tarifaire entre la voirie et les ouvrages.




* **Spécifications fonctionnelles & règles métier :**
* Fiche d'ouvrage CERTU : type (`A` Aérien, `S` Souterrain, `T` Terre-plein), capacité publique banalisée, tarif horaire (`1re h`, `2e h`), tarif abonnement mensuel, nombre d'abonnés (avec coefficient de foisonnement standard de `2/3`), fréquence de saturation (`H/J/S/M/A/JAM`).




* Calcul automatique des ratios de *cohérence tarifaire* (TarifmensuelTarifhoraire, valeur moyenne de référence `~70`) et du *coefficient d'usage*.








* **Critères d'acceptation :**
* Le système signale automatiquement si le stationnement sur voirie est moins cher ou plus permissif que le parking souterrain adjacent (facteur de saturation de la rue).






### US-63 — Enquête embarquée « Temps moyen de recherche d'une place » (Méthode Sareco) `[P2 - Extension CERTU]`


* **Enoncé :** En tant qu'**enquêteur au volant**, je veux utiliser un mode chronomètre et traceur GPS dédié pour mesurer le temps réel et la distance parcourue pour trouver une place libre autour d'une destination dans un rayon de `250 m`, ainsi que la distance de marche à pied finale, afin d'objectiver le ressenti des automobilistes.




* **Spécifications fonctionnelles & règles métier :**
* Tracé automatique de l'isochrone/rayon de `250 m` autour du point de destination fictif.




* Bouton `Démarrer la recherche` : enregistre la trace GPS, le temps écoulé et la distance parcourue.




* Règles méthodologiques CERTU/Sareco intégrées :
* Arrêt et alerte `Échec 20'` si aucune place n'est trouvée au bout de `20 min` avec `> 1 km` parcouru, ou `Échec 30'` au bout de `30 min` avec `< 1 km` ;




* Si place trouvée à `< 50 m` du point de départ : temps de recherche enregistré à `0` ;




* Enregistrement de la distance de marche à pied entre la place trouvée et le point de destination.












* **Critères d'acceptation :**
* Le tableau de dépouillement calcule automatiquement la durée moyenne de recherche, la distance moyenne parcourue en voiture, la vitesse commerciale et la distance moyenne de marche à pied.










### US-64 — Questionnaire mobile d'interview sur voie publique / cordon de zone `[P2 - Extension CERTU]`


* **Enoncé :** En tant qu'**enquêteur terrain**, je veux disposer d'un formulaire mobile ultra-rapide (30 secondes) pour interroger les piétons ou automobilistes en cordon de zone, en pointant sur la carte leur lieu de stationnement et leur destination finale, afin de mesurer les phénomènes de report entre quartiers.




* **Spécifications fonctionnelles & règles métier :**
* Questions normalisées CERTU : profil (`Résident`, `Actif`, `Visiteur`), motif du déplacement (`Achat`, `Travail`, `Loisir`, `Démarche`), pointage cartographique du lieu de stationnement, pointage de la destination finale, calcul automatique de la distance de marche acceptée, durée prévue, satisfaction.








* **Critères d'acceptation :**
* Génération automatique d'une carte des flux déficitaires/bénéficiaires entre quartiers (lignes d'origine-destination piétonne).










---


## EPIC 10 — Supervision temps réel & Contrôle qualité d'enquête


### US-65 — Cockpit de suivi en direct des tournées terrain `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chef d'enquête**, je veux suivre en temps réel sur un écran de contrôle l'avancement de chaque circuit et de chaque enquêteur (pourcentage de places relevées sur le passage en cours, heure de départ, dernière position connue), afin de piloter la campagne en direct.
* **Spécifications fonctionnelles & règles métier :**
* Tableau matriciel `Circuits × Passages horaires` avec barres de progression en direct (ex. `Circuit A — Passage 08h : 185/200 places (92 %)`).
* Affichage sur carte de la progression colorée des places relevées sur le tour en cours.




* **Critères d'acceptation :**
* Le tableau de supervision se met à jour en temps réel (WebSockets / Supabase Realtime) dès la synchronisation des smartphones terrain.






### US-66 — Alertes automatiques de dérive horaire, d'oubli ou d'incohérence `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **responsable qualité**, je veux être alerté automatiquement si un enquêteur prend plus de 15 minutes de retard sur son cadencement horaire, saute un tronçon entier ou saisit une anomalie statistique manifeste, afin d'intervenir immédiatement.
* **Spécifications fonctionnelles & règles métier :**
* Règles de détection d'anomalies :
* *Dérive horaire* : durée d'un passage dépassant `65 minutes` pour un cadencement horaire ;




* *Tronçon oublié* : passage clôturé avec `0` observation sur un tronçon actif ;
* *Rupture brutale* : passage de `95 %` d'occupation à `0 %` sur un tronçon d'un passage à l'autre sans événement déclaré.








* **Critères d'acceptation :**
* Les alertes apparaissent dans un panneau dédié avec lien direct vers le tronçon ou l'enquêteur concerné.






### US-67 — Workflow de contrôle qualité et gel officiel des données `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chef d'enquête**, je veux pouvoir réviser, corriger avec traçabilité (audit log) puis verrouiller officiellement les données d'une journée d'enquête, afin de figer le jeu de données validé servant aux calculs décisionnels et aux publications.
* **Spécifications fonctionnelles & règles métier :**
* Toute modification effectuée en back-office après la collecte conserve la valeur terrain initiale et enregistre l'auteur, la date et le motif de la correction.
* Passage au statut `Verrouillée (Validée)` empêchant toute altération accidentelle des relevés.




* **Critères d'acceptation :**
* Une campagne verrouillée affiche un sceau « Données certifiées » sur l'ensemble des tableaux de bord et exports.






---


## EPIC 11 — Observatoire du stationnement, Administration & Interopérabilité


### US-68 — Architecture multi-collectivités et portail d'agence d'urbanisme `[P2 - Extension Observatoire]`


* **Enoncé :** En tant qu'**administrateur d'une agence d'urbanisme** (telle que l'AUDAT.VAR), je veux gérer plusieurs communes membres de manière strictement cloisonnée tout en disposant d'une vue consolidée à l'échelle intercommunale, afin de mutualiser la plateforme sur tout le département.
* **Spécifications fonctionnelles & règles métier :**
* Architecture multi-tenant (`Organisations` / `Collectivités`).
* Possibilité de comparer les ratios normalisés entre communes de taille comparable (ex. villes moyennes vs pôles touristiques du littoral).








* **Critères d'acceptation :**
* Un utilisateur rattaché à la Commune A ne voit que les campagnes de la Commune A, tandis que l'administrateur de l'agence d'urbanisme accède à l'ensemble des territoires.






### US-69 — Gestion granulaire des rôles et permissions (RBAC) `[P1 - Produit Cœur]`


* **Enoncé :** En tant qu'**administrateur**, je veux attribuer des rôles précis aux intervenants (*Administrateur*, *Chargé d'études*, *Géomaticien*, *Enquêteur terrain*, *Élu / Partenaire en lecture seule*), afin de sécuriser l'accès aux fonctionnalités d'édition et aux données.
* **Spécifications fonctionnelles & règles métier :**
* L'enquêteur terrain n'accède qu'aux circuits qui lui sont assignés via son lien/QR code.
* L'élu ou le représentant des commerçants accède uniquement aux tableaux de bord de restitution et simulateurs en lecture seule.




* **Critères d'acceptation :**
* Les contrôles d'accès sont appliqués à la fois sur l'interface utilisateur et au niveau des politiques de sécurité de la base de données (Row-Level Security).






### US-70 — Observatoire longitudinal pluriannuel du stationnement `[P2 - Extension Observatoire]`


* **Enoncé :** En tant que **responsable d'observatoire**, je veux suivre sur plusieurs années l'évolution des indicateurs clés de stationnement d'une agglomération (offre payante vs gratuite, taux de respect, densité à l'hectare, nombre de places payantes pour 1 000 habitants), afin d'évaluer le Plan de Mobilité (PDM / PDU).




* **Spécifications fonctionnelles & règles métier :**
* Tableaux de bord chronologiques multi-campagnes par secteur urbain.




* Calcul des indicateurs macro-urbains CERTU : *Nombre de places payantes sur voirie pour 1 000 habitants* (références : `< 5` faible, `> 12` élevé).








* **Critères d'acceptation :**
* L'observatoire affiche les courbes d'évolution annuelle et génère une fiche de suivi standardisée par secteur.










### US-71 — Croisement avec les données d'exploitation externes (Horodateurs & PV) `[P2 - Extension Observatoire]`


* **Enoncé :** En tant que **chargé d'études**, je veux importer les statistiques annuelles d'exploitation des horodateurs, paiements mobiles et procès-verbaux (FPS/PV), afin de calculer le taux de fraude réel et la durée moyenne payée.




* **Spécifications fonctionnelles & règles métier :**
* Import CSV des données d'exploitation voirie/parcs : recettes totales TTC, nombre d'heures payées, tarif moyen `1re heure`, nombre de PV/FPS émis.




* Calcul automatique des ratios d'exploitation CERTU : *Durée moyenne payée*, *Heures payées par place et par an* (référence voirie rotative bien exploitée : `~1 200 h/an`), *Nombre de PV par place et par mois* (référence : `~2 PV/place/mois`).








* **Critères d'acceptation :**
* La plateforme croise le taux d'occupation réel mesuré sur le terrain avec le volume d'heures payées aux horodateurs pour révéler le taux de non-paiement réel.










### US-72 — Générateur automatique de rapport de synthèse exécutif (PDF) `[P1 - Produit Cœur]`


* **Enoncé :** En tant que **chargé d'études**, je veux générer en un clic un rapport de synthèse PDF professionnel et mis en page, afin de le diffuser immédiatement aux élus, services techniques et commerçants sans retraitement bureautique fastidieux.
* **Spécifications fonctionnelles & règles métier :**
* Structure automatique du dossier : page de garde, fiche signalétique CERTU du secteur, cartes haute résolution (offre réglementaire, taux d'occupation, points noirs hors-case), graphique empilé des 6 classes de durées, tableau des ratios clés et synthèse des recommandations.








* **Critères d'acceptation :**
* Le PDF est généré en moins de 10 secondes avec une mise en page prête à l'impression (format A4).






### US-73 — Publication Open Data automatisée et API REST documentée `[P2 - Extension Observatoire]`


* **Enoncé :** En tant que **développeur ou responsable Open Data** d'une collectivité, je veux interroger une API REST sécurisée ou exporter un jeu de données conforme aux schémas nationaux (`schema.data.gouv.fr`), afin d'alimenter le portail Open Data de la ville et le SIG interne.
* **Spécifications fonctionnelles & règles métier :**
* Endpoints REST JSON/GeoJSON (`/api/v1/campaigns/{id}/spots`, `/observations`, `/ratios`) protégés par clé API.
* Garantie d'anonymisation totale avant exposition publique.




* **Critères d'acceptation :**
* La documentation OpenAPI (Swagger) permet de requêter les indicateurs agrégés par tronçon et de les intégrer dans un tableau de bord externe.






---


## EPIC 12 — Mode Démonstration Jury (POC Hack’in Var) & Benchmark Papier vs Numérique


### US-74 — Générateur de scénario de démonstration clé en main (POC Jury) `[P0 - MVP POC]`


* **Enoncé :** En tant que **membre de l'équipe hackathon**, je veux pouvoir initialiser en un clic un environnement de démonstration complet conforme au cahier des charges du jury (`~20 places`, `2 circuits A et B`, `3 passages simulés`, identifiants factices, `1 véhicule hors-case`), afin de garantir une présentation fluide et sans aléa devant le jury.




* **Spécifications fonctionnelles & règles métier :**
* Création instantanée d'un quartier test (ex. centre-ville de Toulon / Var) comprenant :
* `20 emplacements` cartographiés (`P01` à `P16` marquées + une section sans marquage `S01` de capacité `4`) ;




* `2 circuits` équilibrés (`Circuit A` : 10 places, `Circuit B` : 10 places) ;




* Option de pré-remplissage des 2 premiers passages (`07h` et `08h`) maintenant exactement le même taux d'occupation (ex. `15/20 places occupées`, soit `75 %`) tout en renouvelant `6 véhicules` sur le Circuit B (forte rotation) contre `0` sur le Circuit A (ventouses), et permettant de jouer le **3ᵉ passage (`09h`) en direct sur smartphone** devant le jury avec ajout d'un **véhicule hors-case**.












* **Critères d'acceptation :**
* Un bouton « Charger le scénario Démo Jury » réinitialise et prépare l'intégralité du jeu de test en moins de 2 secondes.










### US-75 — Rejeu cartographique animé des 3 passages et inspection des observations `[P0 - MVP POC]`


* **Enoncé :** En tant que **membre du jury**, je veux pouvoir faire défiler pas à pas sur la carte interactive les 3 passages enregistrés depuis le smartphone, voir s'afficher l'emplacement exact de chaque observation (y compris le véhicule hors-case) et consulter la grille Occupation–Rotation générée par l'export CSV, afin de vérifier la traçabilité de bout en bout.




* **Spécifications fonctionnelles & règles métier :**
* Sélecteur visuel `Passage 1 (07h)` → `Passage 2 (08h)` → `Passage 3 (09h)` mettant à jour sur la carte :
* Les places restées occupées par le même véhicule (icône cadenas / `=`) ;
* Les places où un changement de véhicule a eu lieu à occupation constante (halo de rotation) ;
* Le marqueur rouge géolocalisé du véhicule hors-case rattaché à sa section.








* Bouton d'affichage côte à côte de la carte et de la grille matricielle reconstituée depuis le CSV exporté.








* **Critères d'acceptation :**
* Chaque point observé sur le smartphone est retrouvé à sa position exacte sur la carte, et l'export CSV reconstruit sans erreur la grille de rotation complète.










### US-76 — Module de benchmark comparatif « Relevé Papier vs Smartphone » `[P0 - MVP POC]`


* **Enoncé :** En tant que **membre de l'équipe hackathon**, je veux mesurer et afficher automatiquement le gain de temps et la réduction des erreurs de localisation et de rapprochement obtenus par notre outil mobile par rapport à un relevé papier témoin sur le même circuit, afin de démontrer quantitativement la valeur de la solution devant le jury.




* **Spécifications fonctionnelles & règles métier :**
* Panneau de métriques comparatives calculées sur le circuit de démonstration (20 places × 3 passages) :
* **Temps total de saisie terrain** (ex. `1 min 45 s` sur mobile grâce au pré-remplissage `=` et au scan vs `6 min 30 s` sur grille papier, soit **-73 % de temps terrain**) ;




* **Temps de dépouillement et saisie informatique** (`0 s` automatisé vs `15 min` de ressaisie Excel/SIG) ;
* **Taux d'erreur de localisation et de décalage de ligne** (`0 %` grâce au guidage séquentiel et au verrouillage des places vs risque élevé de décalage sur grille papier) ;




* **Taux d'erreur de rapprochement inter-passages** (assisté par IA/fragment vs relecture manuelle de colonnes).












* **Critères d'acceptation :**
* L'écran de benchmark affiche le chronomètre réel des passages joués sur smartphone en direct et le compare aux temps de référence du relevé manuel.


je veux faire une plateforme et je veux que tu me fasses le plus d'user story possibles. Voila les idées : Voici le résumé synthétique ainsi que la transcription complète de l'enregistrement audio, qui porte sur la conception d'un outil numérique d'enquête de stationnement lors d'un hackathon, en intégrant les contraintes liées au RGPD.

Résumé Synthétique
1. Contexte et Objectif
Lors d'un hackathon, Philippe (coach et membre d'un FabLab) accompagne une équipe développant une application d'enquête sur le stationnement urbain pour les collectivités locales. L'objectif est de mesurer les durées de stationnement (courte et longue durée) et de comprendre les usages (résidents, actifs/voitures-ventouses, visiteurs de commerces) afin d'aider les villes à réguler l'espace public (rotation des places, stationnement payant).

2. L'enjeu central : la conformité RGPD
Le relevé traditionnel des plaques d'immatriculation pose un problème majeur de protection des données personnelles (RGPD) et suscite la méfiance des passants.

- La limite des plaques : Même avec un relevé partiel ou une anonymisation rapide après comptage, la collecte de plaques reste juridiquement sensible et intrusive.
- L'alternative proposée : Utiliser l'IA et la reconnaissance visuelle (via caméra/smartphone, à pied ou à vélo) pour identifier les véhicules sans lire les plaques, en croisant des critères non nominatifs : type/modèle de véhicule, couleur, et géolocalisation précise (place de stationnement).
3. Architecture et fonctionnement de l'outil envisagé

- Préparation : Repérage des places de stationnement (potentiellement automatisé via des vues aériennes/orthophotos par IA) et définition de l'itinéraire de l'enquêteur.
- Collecte sur le terrain : L'enquêteur suit un tracé sur son téléphone et filme ou photographie les véhicules. L'IA détecte les changements d'un passage à l'autre.
- Exploitation (Dataviz) : Génération de graphiques et statistiques de rotation (taux d'occupation, durée moyenne, typologie des usagers) sans conserver de données personnelles.
4. Décision de l'équipe
Plutôt que de partir sur la lecture de plaques (solution de facilité mais bloquante juridiquement à terme), l'équipe décide de s'orienter directement vers la reconnaissance visuelle de véhicules (modèle + couleur + position), jugée plus pérenne et viable pour les collectivités.

Transcription
(Note : L'enregistrement se déroule dans un environnement bruyant avec plusieurs interlocuteurs : Philippe le coach, et les membres de l'équipe du hackathon).

Voix en arrière-plan (début d'enregistrement) :
...et vous vous en souviendrez. Gardez tout ça... c'est super important. Ça va ? Et surtout avec l'IA, c'est plus simple d'avoir de l'audio... Bon voilà, donc tout ça pour ça, je voulais vous montrer hier, mais à partir de ça, on va pouvoir mesurer le stationnement de longue durée, de courte durée, et regarder si le fonctionnement est cohérent. Mais ça, on pourra en parler plus tard. Ça sera plutôt le... qu'est-ce qu'on fait avec cet outil, avec cette donnée. Et c'est quand même aussi important que vous l'ayez en tête.
— Ah merci.
— Par rapport... Il faut des câbles un peu longs. Sur les poteaux à priori... Et si on tire dessus, ça va peut-être allonger le câble. C'est la rallonge... Parce que vous avez la prise un peu non ? Ah ben tu peux aller là-bas... Oui, c'est ça.

Philippe (le coach) :
Bonjour. Je me présente : Philippe, je suis coach. Je travaille habituellement en FabLab en tant qu'associatif et je participe régulièrement aux hackathons avec... un peu partout l'été. Et aussi en hackathon, je m'occupe particulièrement de la data. Donc, je venais vous poser quelques questions basiques pour voir où vous en êtes, si vous avez des points bloquants, etc. Je vous ai écoutés parler...

Un membre de l'équipe :
C'est une école...

Philippe :
...et vous faisiez des relevés de plaques d'immatriculation. Au niveau RGPD, c'est "RGPD compliant" ou pas ?

Membre de l'équipe :
Ouais, ça c'est un sujet. Alors, ces enquêtes, elles sont portées par les collectivités publiques. C'est le même sujet que le LAPI (Lecture Automatisée des Plaques d'Immatriculation). Aujourd'hui, il y a des voitures de police qui vont lire les plaques...

Philippe :
C'est un sujet RGPD. Le fait de faire une lecture partielle des plaques n'enlève pas totalement le sujet RGPD.

Membre de l'équipe :
Oui, je sais. Donc après, l'enjeu, c'est de pouvoir anonymiser rapidement ce sujet-là. En tout cas, dans l'espace public, sont menées des enquêtes de ce type-là, et aussi ce qu'on appelle des enquêtes cordon. Vous avez déjà, je pense, tous vu quand on est en voiture sur des ronds-points, il y a des gens avec des dictaphones qui parlent quand on nous voit passer. En fait, ils dictent les plaques des voitures qui passent. Et tu mets plusieurs enquêteurs... tu as un tronçon avec des intersections, tu mets des enquêteurs aux intersections, et ça permet de savoir où vont les voitures. On sait qu'on a 1 000 voitures qui rentrent par là ou qu'un tiers des voitures s'est réparti de telle manière. Donc là, on est typiquement aussi sur un sujet sensible RGPD, où on va faire une lecture, donc on va se servir dans l'exploitation RGPD que des points de comptage, et une fois qu'on a établi qu'il y avait 1 000 voitures qui se répartissaient de telle manière, on efface.

Philippe :
Ouais, c'est vrai.

Membre de l'équipe :
En tout cas là, sur ces relevés de stationnement, on peut prendre un relevé partiel pour ne pas retomber sur le véhicule. Mais on est en limite... on est en limite du sujet RGPD. Et ça pose souvent un problème aux enquêteurs, c'est qu'ils sont souvent alpagués par les gens dans la rue à dire : "Mais pourquoi est-ce que vous relevez la plaque ?". Souvent, il faut qu'il y ait un peu un courrier de la commune qui explique.
Le cas de Dijon, c'est... ils ont réparti le parking, donc c'est devenu payant sur toute la surface. Et pour les locaux, ils paient aussi, les habitants de la rue paient aussi pour garer leur voiture, mais c'est un abonnement annuel à bas prix. Mais systématiquement, il y a des voitures qui passent et qui relèvent les plaques de voitures. Ils disent : "Ben moi, ça m'embête qu'on sache quand je suis là, quand je suis parti, plutôt que d'avoir deux-trois caméras dans la ville qui vont relever les plaques, on sait où j'ai été, etc." C'est assez intrusif, je trouve.

Un autre membre de l'équipe :
Après, d'un point de vue enquête, ça se comprend. Je poste un pisteur ici, un pisteur ici, un pisteur ici. Quand celui-là voit passer la même plaque d'immatriculation, on peut compter +1 et pouf, la plaque s'en va. Elle ne reste même pas dans l'application, hormis le temps nécessaire à l'analyse.

Philippe :
Oui, mais elle existe quand même. C'est tout le problème du sujet RGPD. Alors après, on peut manipuler de la donnée RGPD, ce n'est pas interdit. La question c'est qu'il ne faut pas collecter plus que l'usage nécessaire. Donc c'est là où il y a un sujet de pouvoir... Pour moi, ça fait partie du sujet du hackathon. On a commencé à en parler hier parce que c'est une question que tu te posais, je crois, sur ce sujet RGPD. On pourrait aussi se dire qu'à la fin de la journée, les données sont cryptées et il ne reste que ces graphiques. On sait qu'on a eu une voiture qui était là de 6h à 20h... enfin non, on sait qu'il y avait trois voitures de 6h à 20h, qu'il y en avait une qui n'est restée qu'une heure. Ça, ça suffit en fait pour le graphique.

Membre de l'équipe :
On peut aller plus loin à l'échelle d'une ville ou à l'échelle d'un grand quartier, on peut aussi suivre la voiture, c'est-à-dire que... Je ne vais pas vous prendre trop de temps, mais c'est un sujet passionnant sur le stationnement. Ces enquêtes, ça permet de comprendre comment vit la ville et comment est utilisé en fait cet espace. Le matin à 6h, j'ai une Corsa rouge ou la BE-510 qui est là. Elle part à 7h, mais je l'ai vue une fois dans mon enquête, et je vais la revoir à 19h. Du coup là, on sait que c'est un résident qui a besoin de sa voiture pour aller travailler. Et après, il y a des... parfois on va voir qu'entre midi et deux, la même voiture elle revient, mais elle est en stationnement illicite, parce que le résident il est revenu manger chez lui, il n'a pas trouvé de place. Et on va se rendre compte... alors s'il ne trouve pas de place sur des espaces qui sont fortement utilisés par des visiteurs de commerces, etc., c'est différent que si les places sont occupées toute la journée par les actifs. Un actif, c'est ce qu'on appelle les "voitures-ventouses", c'est un terme. Et bien souvent, il y a un conflit d'usage, on est en conflit dans les catégories d'usagers. Il y a trois catégories d'usagers : il y a les actifs, il y a les résidents, et il y a les visiteurs des commerces. Mais l'actif, c'est celui qui est le plus fort dans la ville, parce que c'est l'actif qui ouvre les commerces ou qui ouvre le guichet de la banque ou de la commune pour faire les passeports, je ne sais quoi. Donc que ça soit de l'acteur privé ou public, l'actif c'est le premier qui vient ouvrir les volets et donc du coup c'est le premier arrivé, premier servi. Et on est tous pareils : si la place est sympa et pas loin, on prend la place la plus sympa et celle qui n'est pas loin. C'est-à-dire que les commerçants sont les premiers, sont les premières voitures-ventouses à gêner eux-mêmes le fonctionnement de leur commerce, puis à demander du stationnement minute, 15 minutes, etc. Et en France, on pense toujours qu'on met du stationnement payant pour emmerder les gens, mais en réalité le but du stationnement payant, c'est d'augmenter la rotation. Sur une place, sur 20 m² d'espace public qui appartient à tous, on met une voiture dans la journée si c'est une voiture d'actif. Si cette place est limitée à 1 heure, et bien elle va monter à 8, 10 voitures sur le même espace public, on va pouvoir mettre 10 voitures. Donc à la place de prendre 100 m² d'espace public, avec 20 m², ça permet d'acheter 10 baguettes. Et peut-être que l'actif, lui qui va rester 8 heures dans la journée, il pourrait se garer 300 m, 400 m plus loin que devant son commerce. Il peut marcher un petit peu plus que celui qui allait acheter sa baguette de pain. Et qu'est-ce qu'il va... et on l'a déjà, je pense, aussi tous fait : on est pressé, on va acheter sa baguette de pain, on va se garer sur le trottoir, en double file, sur un passage piéton, et quand on est un piéton, et bien on ne comprend pas pourquoi est-ce que des voitures sont garées là. Et on a tous l'argument de se dire : "Mais je ne reste pas longtemps, je reste 5 minutes pour prendre la baguette de pain". Sauf que toute la journée, il y a des gens qui s'arrêtent 5 minutes, et toute la journée, quand tu es avec ta poussette, eh ben... On trouve ça légitime en tant qu'automobiliste de protéger sa voiture en la mettant sur le trottoir, mais on va mettre des piétons en danger parce que les piétons sont obligés d'aller sur la chaussée. Bien souvent. Et donc c'est pour ça qu'on fait ces enquêtes, c'est pour objectiver tout ça.

Philippe :
OK. Donc vous allez rentrer ces datas dans un modèle ? C'est qui qui saisit ? Vous avez une interface de saisie ?

Membre de l'équipe :
Alors du coup là, ce que je disais, c'est qu'à l'ancienne, on fait ça au papier. Et aujourd'hui l'idée c'est de se dire... de donner le téléphone à un enquêteur et de lui dire : "Vas-y, tu as dedans ton tracé, ton itinéraire, et tu fais ton relevé".

Philippe :
D'accord. Et le relevé se fait... la question c'est : est-ce que ça se fait en dictée ? On peut le faire avec la caméra ?

Membre de l'équipe :
Soit tu photographies, OpenCV, reconnaissance de plaques, reconnaissance des caractères, et puis tu gardes tout, soit tu en enlèves une partie pour repasser après. Il y a peut-être des choses un peu révolutionnaires. Alors, il y a un problème, c'est que lire les plaques de voitures... les voitures elles sont garées, donc on ne peut pas passer très vite. Mais peut-être que c'est là où...
Si aujourd'hui on peut gagner du temps, à la place de se dire "j'ai 200 places par enquêteur", où j'ai 1 000 places dans ma possibilité : si je suis en vélo, peut-être que je peux faire 400 sur un itinéraire. Tu peux aussi, si on parle sur l'anonymisation, les places sont géo-taguées, donc c'est à peu près... Quand tu passes une première fois avec ton vélo, tu vois, au lieu d'avoir un catalogue de plaques, tu as un catalogue de voitures. Et "j'ai une voiture blanche R5 à cet endroit-là", et puis la suivante, puis la suivante. Et l'IA, elle peut reconstruire le chemin de voitures, et quand on passe une deuxième fois, il dit : "Ah, là ça a changé, là ça a changé, là ça a changé". Et là donc du coup, tu n'es plus sur la lecture d'une plaque qui est personnelle, mais tu es sur un véhicule. Donc ton visuel, il sera sur des véhicules. Il faudra un catalogue de voitures, mais bon, ça je pense qu'à force de tourner dans la rue, on finit par... on les connaît après les voitures.

Un autre membre de l'équipe :
Bon après, il y a plein de choses : il y a la couleur, il y a la voiture...

Philippe :
Ouais, le modèle. Même la manière dont elle est garée, ça se trouve.

Membre de l'équipe :
Ouais, ça peut faire partie des sujets, mais alors la couleur, je ne suis pas sûr qu'on ait une assez bonne diversité de couleurs, mais c'est vrai qu'on pourrait imaginer de se dire : "Je m'arrête à chaque voiture et je prends sa couleur", ou un élément particulier de la voiture qui permet de la reconnaître.

Philippe :
Ben déjà, couleur plus modèle, on n'est pas sur du 100 % de réussite comme la plaque, mais...

Membre de l'équipe :
Mais le modèle, il te faudra un catalogue de modèles. Ça sera... Si on prend de l'IA, ça va... le catalogue de véhicules, c'est relativement assez facile à trouver. Le truc c'est de le faire. Et là vous êtes vraiment contraints par le temps, mais vous pouvez poser l'idée et les bases, et puis voir comment aller plus loin après. OK. Bon allez, je ne vous embête pas plus, je vous laisse finir. Si vous avez besoin...

Membres de l'équipe (entre eux, après le départ de Philippe) :
— Merci beaucoup.
— Ouais, et donc du coup sur les étapes, il y a l'outil que je mets au centre, vraiment l'outil de saisie. Je mets en pointillés la préparation du terrain, du cheminement, le repérage des places de stationnement, si vous avez du temps. Et après, je mets en pointillés la partie exploitation, exploitation data quoi. Dataviz. Je pense que le plus sympa pour vous, c'est cette partie... l'outil de toute façon vous n'avez pas le choix, et peut-être plus la partie exploitation dataviz : une fois que j'ai de la donnée, est-ce que je la traite ou pas, est-ce que je fais du graphe. Et moi je l'ai déjà testé, à partir de planches orthophotos, de vues aériennes, et apparemment il existe des modules IA qui ont été développés, mais l'IA est capable de repérer ces places de stationnement. Pas tout le temps.

(Discussions secondaires en arrière-plan sur des horaires de train / SNCF / FlixBus qui se superposent)

Suite de la discussion de l'équipe :
— Il a réussi à identifier certaines places. Il existe des modules... il y en a qui ont développé des modules IA mais qui vendent. Donc tous ces éléments-là, il a réussi à identifier, mais par exemple celles-là, il ne les a pas identifiées. Même le stationnement en épi, ça marche plutôt bien. Mais bon, on est sur un module assez différent, vraiment sur une partie différente que la partie outil numérique terrain, ça permet de préparer éventuellement mais...
— Ouais, parce qu'en plus il y a le problème du relief.
— Ouais, c'est très compliqué, mais c'est ce que... Et du coup s'il y a des places derrière le bâtiment, on ne les voit pas quoi.
— Ouais, et puis il y a toute la canopée qui va bloquer. Mais bon, je suis quand même surpris moi de la capacité quand même, là c'est juste avec ChatGPT sur un prompt, il arrive quand même à repérer le stationnement en épi, puis il structure plutôt bien. Après il en loupe...
— Oui, il décale.
— C'est fait avec Chat ça ?
— Ouais. On en parlait aussi hier, c'est que ça on le fait, il l'a mis sur un site avec un outil qui permet ce que je voulais moi, un outil qui me permet du coup de redéplacer, replacer les places, etc. C'est un pré-inventaire : replacer tous les éléments, après je peux exporter, etc. Sauf que j'ai pas développé un outil de reconnaissance visuelle de places. C'est-à-dire que c'est un "one shot" en fait ce qu'il a fait là. Il l'a fait lui-même dans mon environnement ChatGPT et après il me l'a mis en ligne cet exemple-là, mais je ne peux pas le recommencer sans repasser par ChatGPT, évidemment.

(Bribes de conversation sur l'accès à une adresse/un lien)

Reprise de la discussion stratégique de l'équipe :
— Du coup on part comment sur la reconnaissance des véhicules ? On commence au début par plaques et on essaie d'anonymiser le truc, ou on essaie d'aller directement sur les logiques de véhicules, et de modèles, et de couleurs ?
— J'ai peur que si on part sur les plaques, on parte sur un truc et au final sur la stratégie on se retrouve bloqués.
— C'est beaucoup comme ça à la fin, tu te dis : "On est allés vers la facilité, on se retrouve bloqués parce que ben... RGPD c'est de la merde et donc au final on aura fait beaucoup de boulot pour rien quoi". Autant aller direct vers la solution qui est forcément viable à plus long terme quoi. Et même si c'est plus long d'arriver au bout, au moins on peut présenter un échantillon plus intéressant et en montrant qu'on a.

Pour répondre au défi du Hack'n Var (AUDAT.VAR) sur l'enquête de stationnement — et en cohérence avec vos échanges sur le RGPD
et le cahier des charges présenté dans la vidéo — voici une proposition concrète et réalisable le temps du hackathon.

L'idée centrale est de créer une Web App mobile-first (PWA) combinant saisie terrain ultra-rapide et reconnaissance visuelle sans plaque (100 % RGPD-friendly)
.

1. Le concept : "ParkPulse" (ou "ScanPlace")
Plutôt que de relever des plaques d'immatriculation (lourd juridiquement et mal perçu par les passants)
, l'application identifie les véhicules par une empreinte visuelle non nominative couplée à leur position géographique :

- Empreinte véhicule : Type de carrosserie (citadine, SUV, utilitaire) + Couleur dominante + Modèle approximatif (via IA)
- .
- Ancrage spatial : Numéro de la place (P01, P02...) ou coordonnées GPS du tronçon.
2. Les 3 modules à développer pour votre prototype
A. Préparation : La carte des emplacements (Back-office / Desktop)
- Import / Dessin rapide : Une interface cartographique (Leaflet ou Mapbox sur fond OpenStreetMap) permettant de placer des points ou des segments représentant les places (P01 à P50) et de tracer l'itinéraire de la tournée (Circuit A, Circuit B).
- Bonus IA (si vous avez le temps) : Intégration d'une détection automatique des places sur vue aérienne (orthophoto) avec ajustement manuel en glisser-déposer (le "pré-inventaire" évoqué dans votre discussion)
- .
B. Terrain : L'application mobile de relevé (Le cœur du sujet)
Conçue pour être utilisée d'une seule main en marchant (ou à vélo)
:

1. Mode "Guidage séquentiel" : L'application affiche la place suivante sur le parcours (Place P04). L'enquêteur n'a pas besoin de chercher sur la carte.
2. Saisie en 2 gestes (Scan ou Tap) :
  - Option IA (Caméra) : L'enquêteur prend une photo rapide du véhicule. Un modèle de vision (API Gemini Vision, OpenAI Vision ou modèle léger type YOLO/MobileNet) extrait instantanément {type: "Citadine", couleur: "Gris", confiance: 92%} et supprime immédiatement la photo de la mémoire (zéro stockage d'image ou de plaque = RGPD natif)
  - .
  - Option Secours (Boutons rapides) : Si la caméra n'est pas pratique (contre-jour, pluie), 3 gros boutons : Libre, Même véhicule (si le système pré-remplit le passage précédent !), ou Nouveau (sélection icône voiture + pastille couleur en 2 clics).
3. Bouton "Hors-case" (Stationnement illicite) : Un bouton flottant rouge + Hors-case qui géolocalise automatiquement l'enquêteur, rattache le véhicule au tronçon de rue en cours, et note s'il est sur trottoir, double file ou passage piéton
4. .
C. Restitution : Le tableau de bord décisionnel (Dataviz)
À la fin des tournées (ex: 8h, 10h, 12h, 14h, 16h, 18h), l'outil croise les passages par place et génère automatiquement :

- L'histogramme empilé des durées (exactement comme sur la slide "Les durées de stationnement au fil de la journée") : distinction entre très courte durée (<1h), moyenne durée, longue durée et voitures-ventouses (présentes sur tous les relevés)
- .
- La carte de chaleur (Heatmap) des tensions : Rues saturées vs rues sous-utilisées, et points noirs du stationnement hors-case.
- Export Open Data : Téléchargement direct en CSV / GeoJSON pour les SIG (QGIS) des collectivités.
3. Stack technique recommandée (rapide à coder en hackathon)
- Frontend (Mobile + Dashboard) : React / Next.js ou Vue.js avec Tailwind CSS (hébergé sur Vercel pour tester immédiatement sur smartphone).
- Cartographie : Leaflet ou MapLibre GL (gratuit, léger, parfait pour afficher les places P01..P06 et le tracé).
- Base de données & Temps réel : Supabase ou Firebase (permet de synchroniser les relevés du téléphone vers l'écran de démo du jury en direct).
- IA de reconnaissance (sans plaque) : Appel API vers un modèle multimodal (ex: Gemini Flash) avec un prompt strict renvoyant uniquement un JSON {"categorie": "...", "couleur": "..."} sans jamais stocker l'image côté serveur.
4. L'argumentaire clé pour le jury (AUDAT.VAR)
1. Zéro friction RGPD : Aucune plaque lue, aucune photo conservée. L'outil est déployable immédiatement par n'importe quelle mairie sans déclaration lourde ni risque de conflit avec les riverains
2. .
3. Gain de temps massif : Le pré-remplissage intelligent ("Est-ce toujours la Clio blanche à la place P04 ?" -> Oui, 1 clic) divise par 3 le temps de tournée.
4. Données directement actionnables : Le passage du relevé papier à la courbe de rotation permet de justifier objectivement une zone bleue ou un arrêt minute devant les commerces
5. .
Souhaitez-vous que l'on détaille l'architecture de la base de données ou le code d'un premier écran (par exemple l'interface mobile de relevé terrain) ?

https://audat.org/lequipe/
https://audat.org/datautdat-var/
https://atelier-stationnement.seblmlmll.chatgpt.site/

Le sujet du défi est : « Enquêter sur le stationnement : quel outil emporteriez-vous dans la rue ? » 

Le défi consiste à trouver une méthode ou un outil numérique permettant de recueillir des informations sur les places de stationnement dans une rue, afin de mieux comprendre leur utilisation. 

Le premier prototype est : https://atelier-stationnement.seblmlmll.chatgpt.site/ et on aimerait le pousser dans du concret. 