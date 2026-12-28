# AIMZONE

Plateforme web d'entraînement à la visée : comptes, sessions, statistiques et classement.

## Prérequis

- Node.js 20 ou plus récent
- npm

## Lancer le site sur ton ordinateur

1. Décompresse `aimzone.zip`.
2. Ouvre un terminal dans le dossier `aimzone`.
3. Installe les dépendances :

   ```bash
   npm install
   ```

4. (Recommandé) Définis une clé de session privée avant de lancer le serveur.

   macOS / Linux :
   ```bash
   export SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")"
   ```

   Windows PowerShell :
   ```powershell
   $env:SESSION_SECRET = node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

5. Lance le serveur :

   ```bash
   npm start
   ```

6. Ouvre **http://localhost:3000** dans ton navigateur.

La base SQLite et les sessions sont créées automatiquement dans `data/`.

## Fonctionnalités

- Inscription et connexion avec mots de passe hachés (bcrypt).
- Session serveur et protection CSRF.
- Trois mini-jeux : Precision, Reflex et Speed.
- Enregistrement des scores pour les joueurs connectés.
- Dashboard personnel et historique.
- Classement mondial basé sur les meilleurs scores.

## Avant une mise en ligne publique

Ce projet est une base fonctionnelle, pas une plateforme anti-triche certifiée. Les résultats sont contrôlés côté serveur sur leur format et leurs limites, mais un joueur déterminé pourrait encore falsifier des requêtes. Pour un vrai classement compétitif, il faudra faire valider les sessions côté serveur ou ajouter une preuve de session.

Avant le déploiement :
- définir `SESSION_SECRET` avec une valeur longue et aléatoire ;
- utiliser HTTPS et `NODE_ENV=production` ;
- configurer des sauvegardes de `data/` ;
- utiliser un hébergement Node.js qui conserve les fichiers SQLite ;
- ajouter une politique de confidentialité et des conditions d'utilisation si le site est ouvert au public.

AIMZONE est un projet indépendant et non officiel, sans affiliation avec Riot Games ou VALORANT.


## Déploiement Render avec SQLite

Pour conserver les comptes et les scores SQLite sur Render, le service doit utiliser un plan qui prend en charge les disques persistants.
Dans les variables d'environnement, définis `DATA_DIR=/var/data` et attache un disque persistant avec le point de montage `/var/data`.
Définis aussi `SESSION_SECRET` avec une longue valeur aléatoire.
Un service gratuit Render ne peut pas utiliser de disque persistant et se met en veille après inactivité.
