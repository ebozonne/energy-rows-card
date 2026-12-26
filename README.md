[![hacs_badge](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
![Status](https://img.shields.io/badge/status-beta-yellow.svg)

# Energy Rows Card

**Read this in other languages:** [Français](README.fr.md) | [English](README.md)

Two compact Home Assistant cards, one row per device: **Power Rows** shows when each device draws power, **Battery Rows** shows battery levels and spots the devices that have gone silent.

## ✨ Features

### Power Rows (`custom:power-rows-card`)

![Power Rows with a glass theme over 7 days: live values (light), values under the pointer (dark)](images/power-rows.png)

* **Color follows the load**: black, violet, red, yellow, then white at the rated power of each device.
* **Comparable rows**: one time axis and one height scale for all, nights shaded.
* **Live**: current power of each device and total on the right; slide over the curves to read any moment.

### Battery Rows (`custom:battery-rows-card`)

![Battery Rows with a glass theme, light and dark](images/battery-rows.png)

* **No list to write**: every device with a battery level in % is found automatically, except phones.
* **Level at a glance**: the bar and the icon fade as the battery drains; the accent color marks 40 % and below; lowest levels first.
* **Temperature on top**: when the device has a temperature sensor, its last days are drawn over the bar.
* **Silent devices first** (⚠️): the battery level often stays frozen when a device dies. The card looks at its last sign of life instead.

Both follow your theme: colors, corners, reflections, light or dark.

## 📥 Installation via HACS

**One click:**

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=ebozonne&repository=energy-rows-card&category=plugin)

Download **Energy Rows Card**, then reload the page (Ctrl+F5, or clear the app cache in the Companion app).

**Manually in HACS:**

1. Open **HACS** in Home Assistant.
2. Top-right menu (three dots) → **Custom repositories**.
3. Add the URL of this repository: `https://github.com/ebozonne/energy-rows-card`, type **Dashboard**.
4. Search for **Energy Rows Card** in HACS and click **Download**.
5. Reload the page.

> [!NOTE]
> While the cards are in beta, enable the pre-releases for this repository in HACS to see the beta versions.

**Manually:** copy `dist/energy-rows-card.js` to `/config/www/`, then **Settings → Dashboards → ⋮ → Resources → Add resource**: URL `/local/energy-rows-card.js`, type **JavaScript module**.

## ⚙️ Configuration

The cards are set in YAML (no visual editor yet).

### Power Rows

```yaml
type: custom:power-rows-card
title: Heating
hours: 48
entities:
  - sensor.living_room_heater_power
  - entity: sensor.water_heater_power
    name: Water heater
    icon: mdi:water-boiler
    pmax: 2200
```

| Parameter | Example | Description |
| --- | --- | --- |
| `entities:` | see above | **REQUIRED**: power sensors, in W or kW |
| `title:` | `Heating` | **OPTIONAL**: title on the card |
| `hours:` | `48` | **OPTIONAL**: period shown, 1 to 168 (Default: 48) |
| `max:` | `2300` | **OPTIONAL**: power at the top of each row, in W (Default: automatic) |
| `row_height:` | `38` | **OPTIONAL**: row height in pixels (Default: 38) |
| `total:` | `true` | **OPTIONAL**: total power in the header (Default: true) |
| `night:` | `true` | **OPTIONAL**: shade the nights (Default: true) |

For each entity: `name:`, `icon:` and `pmax:`, the rated power in W, top of the color scale (Default: highest power in the period shown).

### Battery Rows

```yaml
type: custom:battery-rows-card
title: Batteries
```

| Parameter | Example | Description |
| --- | --- | --- |
| `title:` | `Batteries` | **OPTIONAL**: title on the card |
| `hours:` | `72` | **OPTIONAL**: temperature period, 1 to 168 (Default: 72) |
| `row_height:` | `38` | **OPTIONAL**: row height in pixels (Default: 38) |
| `dead_after:` | `12` | **OPTIONAL**: hours without contact before a device is silent (Default: 12) |
| `exclude:` | `[sensor.x_battery]` | **OPTIONAL**: battery sensors to hide |
| `entities:` | `[sensor.y_battery]` | **OPTIONAL**: only these battery sensors (Default: all) |

The icon is the one set on the battery entity in Home Assistant.

## 🔋 How silent devices are detected

* **With a "last seen" sensor** (`sensor.*_last_seen` on the same device): silent after `dead_after` hours without contact. This survives restarts and covers every device, remotes included.
* **Without it**: silent when the temperature has not changed for 24 hours; the time shown stops at the period loaded (`> 3 days`). Devices without a temperature sensor are not watched.

With Zigbee2MQTT, set **Settings → Advanced → Last seen** to `ISO_8601` and restart it, then enable the *Last seen* entities in Home Assistant (they are disabled by default).

## 📄 License

MIT, see [LICENSE](LICENSE).
