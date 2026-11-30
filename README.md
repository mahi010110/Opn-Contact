<div align="center">

# Opn Contact

**Ta recherche de stage, d'alternance ou d'emploi, un jour à la fois.**

Tes données restent sur tes appareils. Pas de compte, pas de serveur, pas de traçage.

[Essayer](https://mahi010110.github.io/Opn-Contact/) ·
[Aide](https://mahi010110.github.io/Opn-Contact/aide.html) ·
[Confidentialité](https://mahi010110.github.io/Opn-Contact/confidentialite.html)

</div>

---

## Le problème

Tu cherches un stage. Tu as vingt entreprises repérées, trois messages
envoyés, deux réponses en attente, et une question qui revient chaque fois
que tu ouvres ton ordinateur : **« je fais quoi maintenant ? »**

Un tableur ne répond pas à ça : il range, il ne pousse pas. Un CRM
professionnel non plus : il est conçu pour des commerciaux, pas pour un
étudiant qui cherche une place.

## Ce que fait Opn Contact

Un carnet de contacts rangés par entreprise, qui te dit quoi faire ensuite.

| L'écran | Ce qu'il te donne |
|---|---|
| **Aujourd'hui** | Ce qu'il y a à faire maintenant : ce qui est en retard, ce qui est prévu, ce qui se tait depuis trop longtemps, et par où commencer quand rien n'est planifié |
| **Mes pistes** | Toutes tes entreprises, leur statut et leur prochaine action. Une liste au téléphone, un tableau sur ordinateur. La barre de recherche comprend « alternance cyber Lille » |
| **Échanger** | Donner tes pistes à ta classe et recevoir les leurs : par QR code, par fichier ou par texte |
| **Moi** | Ton profil, tes CV et lettres, tes modèles d'e-mails, ta copie de sauvegarde |

Et le geste que personne ne peut faire à ta place : **écrire**. L'écran
d'écriture pose sous tes yeux ce que tu sais de l'entreprise, parce qu'un
message qui cite quelque chose de précis obtient nettement plus de réponses
qu'un message générique.

## Ce qui le rend différent

**Le lien humain voyage avec la piste.** Quand un camarade déclare « j'y suis
passé », son prénom part avec la piste : celui qui la reçoit sait à qui
demander conseil. Une candidature portée par quelqu'un de l'intérieur
aboutit bien plus souvent qu'une candidature envoyée à froid.

**Tes données ne partent nulle part.** Elles vivent dans ton navigateur. Le
partage se fait par QR code, de pair à pair chiffré, ou par un fichier `.oc`
que tu passes de la main à la main. Le fichier marche toujours : hors ligne,
derrière le wifi filtré d'un établissement, ou sur une clé USB.

**Ton suivi privé reste privé.** Statuts, notes et journal ne sortent jamais
dans un partage. Seule exception : la synchronisation entre tes propres
appareils, chiffrée de bout en bout.

**Rien ne s'écrase en silence.** Recevoir des données montre toujours un
aperçu avant, et laisse une trentaine de secondes pour annuler après.

## Sous le capot

- **Une application web progressive** en JavaScript pur (modules ES), sans
  framework ni étape de build. Elle s'installe sur l'écran d'accueil et
  fonctionne hors ligne (service worker).
- **Un moteur séparé de l'interface** : `engine/` ne contient que des
  fonctions pures (modèle, fusions, filtres, chiffrement), `ui/` les écrans.
- **Local d'abord** : IndexedDB, avec un coffre facultatif chiffré
  (AES-GCM, clé dérivée du code par PBKDF2) et une phrase de secours.
- **Pair à pair** : WebRTC, avec des relais Nostr publics pour que deux
  appareils se trouvent. Les relais ne voient que du chiffré.
- **Accessible et adaptatif** : deux ergonomies pensées séparément, au pouce
  et à la souris, cibles de 44 px au doigt, thème clair et sombre, texte
  agrandi jusqu'à 200 %.
- **Testé** : les auto-tests du moteur se lancent dans le navigateur, sur
  [`?test`](https://mahi010110.github.io/Opn-Contact/?test).

| | |
|---|---|
| `index.html`, `app.js` | La coque et le routeur |
| `engine/` | Le moteur : modèle, stockage, fusions, chiffrement, recherche |
| `ui/` | Les écrans, un fichier par écran ou par feuille |
| `styles/` | La feuille de l'app et ses jetons de design |
| `assets/` | Polices, icônes et bibliothèques copiées localement, avec leurs licences |
| `tests.js` | Les auto-tests du moteur |

## Ce qu'Opn Contact ne fera jamais

- Aucun serveur, aucun compte, aucune analytique, aucun traçage.
- Aucune publicité, aucune revente ni exploitation de tes données.
- Ton suivi privé ne sort jamais dans un partage avec ton groupe.
- Aucune donnée écrasée sans aperçu et sans possibilité d'annuler.

Ce n'est pas une intention, c'est une contrainte d'architecture : il n'y a
nulle part où envoyer quoi que ce soit.

## L'essayer

Ouvre **[l'application](https://mahi010110.github.io/Opn-Contact/)** dans ton
navigateur. Rien à installer, rien à créer, aucune adresse à donner. Sur
téléphone, ajoute-la à l'écran d'accueil : elle s'ouvre alors comme une
application et marche hors ligne.

## Propriété

**Opn Contact n'est pas un logiciel open source.** Son code est visible pour
que chacun puisse le lire, l'auditer et vérifier ce qu'il fait de ses
données, pas pour être réutilisé.

- **Utiliser l'application** publiée : libre et gratuit, pour tout le monde.
- **Lire le code**, l'étudier, en citer un extrait, signaler une faille :
  autorisé.
- **L'exécuter, l'héberger, le modifier, le redistribuer ou l'exploiter** :
  interdit sans accord écrit.

Les termes exacts sont dans **[`LICENSE`](LICENSE)**. Les composants écrits
par d'autres (bibliothèques, polices, icônes) restent sous leurs propres
licences et sont énumérés dans **[`NOTICE.md`](NOTICE.md)**.

---

<div align="center">
<sub>Copyright © 2026 Maheydine Saadi Hamed Ounchiouene. Tous droits réservés.</sub>
</div>
