# Excellence Elboukhari

Application de gestion du centre : inscriptions, groupes, échéances, encaissements, reçus, parts des professeurs et bilans. Les données sont dans Supabase, donc elles restent disponibles quand l'ordinateur qui a servi au développement est éteint.

## Rôles

| Action | Administrateur | Secrétaire | Associé |
| --- | --- | --- | --- |
| Inviter et désactiver un compte | oui | non | non |
| Inscrire, photo, fiche, groupes | oui | oui | non |
| Encaisser et télécharger un reçu | oui | oui | non |
| Annuler un encaissement | oui | non | non |
| Tarifs, échéance, parts | oui | non | non |
| Bilans, impayés, parts | oui | impayés utiles | lecture seule et export |

L'inscription publique n'existe pas. Un appel direct à l'API utilise la session de la personne connectée : la base refuse l'écriture si le rôle ne le permet pas, et les routes du serveur vérifient le rôle avant d'appeler la base.

## Tarifs préchargés

- **3AC** : maths, physique-chimie, français et SVT à 150 DH. Pack des quatre matières à 500 DH.
- **1BAC** : français 300, maths 250, physique-chimie 200, histoire-géographie 150, éducation islamique 150. Pack français + maths + physique-chimie à 700 DH. Pack français + histoire-géographie + éducation islamique à 600 DH. Pack des cinq matières à 1 000 DH.
- **2BAC** : 250 DH la matière, 500 DH pour deux matières, 700 DH pour les trois. Chaque professeur touche 150 DH par élève inscrit à sa matière, avec ou sans pack.
- **Tronc Commun Sciences** : le niveau existe, sans tarif. L'administrateur les ajoute dans Paramètres.

Modifier un prix du catalogue ne change pas les échéances déjà créées. Une nouvelle formule s'applique à partir du mois suivant. L'administrateur peut corriger le mois en cours seulement s'il n'y a encore aucun encaissement.

Le jour d'échéance par défaut est le 5. Un reste positif devient « En retard » le lendemain de cette date, même après un acompte. La part professeur est calculée dans tous les cas, et elle devient payable selon le réglage : échéance soldée (réglage initial), dès l'inscription, dès le premier versement, ou au prorata.

## Créer le projet Supabase

1. Créez un projet sur [supabase.com](https://supabase.com).
2. Dans Authentication → Providers → Email, **désactivez les inscriptions publiques** (« Allow new users to sign up »).
3. Ouvrez le SQL Editor et exécutez `supabase/migrations/20261204180000_init.sql`.
4. Vérifiez que le bucket privé `student-photos` existe. S'il n'a pas été créé par le script, créez-le à la main, privé, taille max 5 Mo, types JPEG, PNG et WebP.
5. Copiez `.env.example` vers `.env.local` et remplissez l'URL, la clé publique et la clé secrète. La clé secrète ne doit jamais être préfixée par `NEXT_PUBLIC_`.

## Premier administrateur

```bash
npm install
npm run dev
```

Ouvrez `http://localhost:3000/setup`. Le secret est la valeur de `BOOTSTRAP_SECRET` (au moins 12 caractères). Le compte est confirmé tout de suite, sans e-mail. Ensuite, dans `.env.local` et dans Vercel :

```bash
ALLOW_BOOTSTRAP=false
```

Depuis Équipe, l'administrateur crée la secrétaire et l'associé, avec un mot de passe temporaire à transmettre en privé.

## Déployer sur Vercel

1. Poussez le dépôt sur GitHub ou Grok Build.
2. Importez-le dans Vercel.
3. Ajoutez les mêmes variables que `.env.local`, avec `NEXT_PUBLIC_APP_URL` égal à l'adresse Vercel, et `TZ=Africa/Casablanca`.
4. Laissez `ALLOW_BOOTSTRAP=true` seulement le temps de créer l'administrateur, puis passez-le à `false` et redéployez.

Aucun compte Vercel n'était connecté sur la machine qui a préparé ce projet : le déploiement reste à faire avec vos accès.

## Jeu d'essai fictif

Distinct des données réelles. Il refuse de s'exécuter si un élève existe déjà.

```bash
DEMO_SEED_CONFIRM=yes DEMO_PASSWORD='un-mot-de-passe' npm run seed:demo
```

Il crée Inès Démo (pack 2BAC à 700 DH, soldé, trois professeurs à 150 DH) et Adam Démo (pack 3AC à 500 DH, acompte de 200 DH sur un mois déjà échu). Les reçus commencent par `REC-DEMO`. Les comptes `secretaire.demo@example.test` et `associe.demo@example.test` ne sont créés que si `DEMO_PASSWORD` est fourni.

## Vérifications automatiques

```bash
npm test
npm run build
```

Les tests couvrent le passage en retard après un acompte, le pack 2BAC à 700 DH avec 150 DH pour chacun des trois professeurs, le pack 1BAC à 600 DH présent dans la migration, et le fait qu'un ancien montant d'échéance ne suit pas un nouveau prix du catalogue.

## Ce qui reste à brancher avec vos accès

- Le projet Supabase (URL et clés) et l'exécution de la migration.
- La désactivation des inscriptions publiques dans le tableau Supabase.
- Le déploiement Vercel, après `vercel login`.
- Les parts professeurs de 3AC, 1BAC et du Tronc Commun : elles sont volontairement vides et se renseignent dans Paramètres.
- Les tarifs du Tronc Commun Sciences.
