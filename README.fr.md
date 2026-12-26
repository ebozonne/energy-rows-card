[![hacs_badge](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
![Statut](https://img.shields.io/badge/statut-b%C3%AAta-yellow.svg)

# Energy Rows Card

**Lire dans une autre langue :** [Français](README.fr.md) | [English](README.md)

Deux cartes Home Assistant compactes, une ligne par appareil : **Power Rows** montre quand chaque appareil consomme, **Battery Rows** montre le niveau des piles et repère les appareils devenus muets.

## ✨ Fonctionnalités

### Power Rows (`custom:power-rows-card`)

![Power Rows avec un thème « verre » sur 7 jours : valeurs en direct (clair), valeurs sous le curseur (sombre)](images/power-rows.png)

* **La couleur suit la charge** : noir, violet, rouge, jaune, puis blanc à la puissance nominale de chaque appareil.
* **Lignes comparables** : même axe du temps et même échelle de hauteur, nuits ombrées.
* **En direct** : puissance de chaque appareil et total à droite ; glissez sur les courbes pour lire un instant donné.

### Battery Rows (`custom:battery-rows-card`)

![Battery Rows avec un thème « verre », en clair et en sombre](images/battery-rows.png)

* **Aucune liste à écrire** : tous les appareils avec un niveau de batterie en % sont trouvés automatiquement, sauf les téléphones.
* **Niveau d'un coup d'œil** : la barre et l'icône s'effacent quand la pile se vide ; la couleur d'accent signale 40 % et moins ; les plus faibles en premier.
* **Température par-dessus** : si l'appareil a un capteur de température, ses derniers jours sont tracés sur la barre.
* **Appareils muets en tête** (⚠️) : le niveau de batterie reste souvent figé quand un appareil meurt. La carte regarde plutôt son dernier signe de vie.

Les deux suivent votre thème : couleurs, arrondis, reflets, clair ou sombre.

## 📥 Installation via HACS

**En un clic :**

[![Ouvrir votre instance Home Assistant et ouvrir un dépôt dans HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ebozonne&repository=energy-rows-card&category=plugin)

Téléchargez **Energy Rows Card**, puis rechargez la page (Ctrl+F5, ou videz le cache dans l'application Companion).

**À la main dans HACS :**

1. Ouvrez **HACS** dans Home Assistant.
2. Menu en haut à droite (les trois petits points) → **Dépôts personnalisés**.
3. Ajoutez l'URL de ce dépôt : `https://github.com/ebozonne/energy-rows-card`, type **Tableau de bord**.
4. Cherchez **Energy Rows Card** dans HACS et cliquez sur **Télécharger**.
5. Rechargez la page.

> [!NOTE]
> Tant que les cartes sont en bêta, activez les pré-versions de ce dépôt dans HACS pour voir les versions bêta.

**À la main :** copiez `dist/energy-rows-card.js` dans `/config/www/`, puis **Paramètres → Tableaux de bord → ⋮ → Ressources → Ajouter une ressource** : URL `/local/energy-rows-card.js`, type **Module JavaScript**.

## ⚙️ Configuration

Les cartes se règlent en YAML (pas encore d'éditeur visuel).

### Power Rows

```yaml
type: custom:power-rows-card
title: Chauffage
hours: 48
entities:
  - sensor.radiateur_salon_power
  - entity: sensor.chauffe_eau_power
    name: Chauffe-eau
    icon: mdi:water-boiler
    pmax: 2200
```

| Paramètre | Exemple | Description |
| --- | --- | --- |
| `entities:` | voir ci-dessus | **REQUIS** : capteurs de puissance, en W ou kW |
| `title:` | `Chauffage` | **FACULTATIF** : titre sur la carte |
| `hours:` | `48` | **FACULTATIF** : période affichée, de 1 à 168 (défaut : 48) |
| `max:` | `2300` | **FACULTATIF** : puissance en haut de chaque ligne, en W (défaut : automatique) |
| `row_height:` | `38` | **FACULTATIF** : hauteur de ligne en pixels (défaut : 38) |
| `total:` | `true` | **FACULTATIF** : puissance totale dans l'en-tête (défaut : true) |
| `night:` | `true` | **FACULTATIF** : ombrer les nuits (défaut : true) |

Pour chaque entité : `name:`, `icon:` et `pmax:`, la puissance nominale en W, haut de l'échelle de couleurs (défaut : puissance maximale de la période affichée).

### Battery Rows

```yaml
type: custom:battery-rows-card
title: Piles
```

| Paramètre | Exemple | Description |
| --- | --- | --- |
| `title:` | `Piles` | **FACULTATIF** : titre sur la carte |
| `hours:` | `72` | **FACULTATIF** : période de température, de 1 à 168 (défaut : 72) |
| `row_height:` | `38` | **FACULTATIF** : hauteur de ligne en pixels (défaut : 38) |
| `dead_after:` | `12` | **FACULTATIF** : heures sans contact avant de déclarer un appareil muet (défaut : 12) |
| `exclude:` | `[sensor.x_battery]` | **FACULTATIF** : capteurs de batterie à masquer |
| `entities:` | `[sensor.y_battery]` | **FACULTATIF** : seulement ces capteurs de batterie (défaut : tous) |

L'icône est celle définie sur l'entité de batterie dans Home Assistant.

## 🔋 Comment les appareils muets sont détectés

* **Avec un capteur « last seen »** (`sensor.*_last_seen` sur le même appareil) : muet après `dead_after` heures sans contact. Ce repère résiste aux redémarrages et couvre tous les appareils, télécommandes comprises.
* **Sans lui** : muet quand la température n'a pas changé depuis 24 heures ; la durée affichée s'arrête à la période chargée (`> 3 j`). Les appareils sans capteur de température ne sont pas surveillés.

Avec Zigbee2MQTT, réglez **Settings → Advanced → Last seen** sur `ISO_8601` et redémarrez-le, puis activez les entités *Last seen* dans Home Assistant (désactivées par défaut).

## 📄 Licence

MIT, voir [LICENSE](LICENSE).
