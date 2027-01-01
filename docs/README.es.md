<div align="center">

<p>
  <a href="../README.md">简体中文</a>
  &nbsp;·&nbsp;
  <a href="./README.zh-TW.md">繁體中文</a>
  &nbsp;·&nbsp;
  <a href="./README.en.md">English</a>
  &nbsp;·&nbsp;
  <a href="./README.ja.md">日本語</a>
  &nbsp;·&nbsp;
  <a href="./README.ko.md">한국어</a>
  &nbsp;·&nbsp;
  <a href="./README.fr.md">Français</a>
  &nbsp;·&nbsp;
  <a href="./README.de.md">Deutsch</a>
  &nbsp;·&nbsp;
  <strong>Español</strong>
</p>

<img src="../public/icons/icon.svg" alt="TabOS" width="80" height="80" />

<h1>TabOS</h1>

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-0f172a?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest"><strong>Descargar</strong></a>
  &nbsp;|&nbsp;
  <a href="#capturas">Capturas</a>
  &nbsp;|&nbsp;
  <a href="#asistente-ia-grok-bot">Asistente IA</a>
  &nbsp;|&nbsp;
  <a href="#instalación">Instalación</a>
  &nbsp;|&nbsp;
  <a href="#más-detalles">Detalles</a>
</p>

</div>

---

> [!IMPORTANT]
> **TabOS** es un panel de Nueva pestaña para Chrome centrado en **macOS** con toques de **iPadOS**. Incluye un **asistente de IA inspirado en Grok Bot** capaz de controlar la gran mayoría de funciones del proyecto mediante lenguaje natural.

## Capturas

Capturas reales de TabOS (con el asistente/mascota de IA **Grok Bot**, Dock, widgets activos y tarjetas Squircle):

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/preview-workspace.png" alt="Pantalla de espacio de trabajo de TabOS" width="100%" />
      <br />
      <sub><b>Espacio de trabajo</b>: RSS · Monitores del sistema · Hábitos · Recordatorios · Calendario · Reloj mundial · Temporizador</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/preview-daily.png" alt="Pantalla diaria de TabOS" width="100%" />
      <br />
      <sub><b>Pantalla diaria</b>: Búsqueda web · Clima (actual/horas/5 días) · Notas · Reloj · Temporizador · Carpetas</sub>
    </td>
  </tr>
</table>

---

## Filosofía de diseño

| Eje | Enfoque | Detalles |
| :--- | :--- | :--- |
| **macOS primero** | Orden y ventanas | Modales en ventanas, controles de semáforo, efecto Aladino, barra lateral plegable, Dock, menús contextuales, atajos y vidrio esmerilado |
| **Toques de iPadOS** | Cuadrícula ágil | Cuadrícula multipágina con colisiones, carpetas, pilas inteligentes lado a lado, vista móvil y esquinas Squircle G3 |
| **Local-first** | Datos en tu equipo | `chrome.storage.local` (extensión), `localStorage` (web), `IndexedDB` (medios/GIF) y copias JSON |

---

## Asistente IA Grok Bot

TabOS integra un **asistente de IA y mascota de escritorio inspirados en Grok Bot**, diseñado como **centro de control para operar la mayor parte de la aplicación**.

```mermaid
flowchart LR
    A["Lenguaje natural<br/>Texto / Imágenes"] --> B["Asistente IA Grok Bot<br/>Múltiples modelos"]
    B --> C["Lee contexto local<br/>Marcadores · Calendario · Tareas<br/>Notas · Clima · Correo"]
    C --> D["Tarjetas editables<br/>Action Cards"]
    D --> E{"Confirmación"}
    E -- "Ejecutar" --> F["Opera funciones de TabOS<br/>Actualización en vivo"]
    F --> G["Deshacer en 1 clic<br/>Undo"]
    E -- "Editar / Cancelar" --> D
```

### Qué puede controlar

| Área | Capacidades |
| :--- | :--- |
| **Múltiples modelos** | DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini y APIs compatibles personalizadas |
| **Calendario y Tareas** | Gestión de eventos (con suscripciones) y tareas en lote |
| **Notas / Reloj / Calculadora** | Notas Markdown, temporizadores/reloj mundial y comandos de calculadora |
| **Marcadores y Correo** | Metadatos automáticos para marcadores, **Gmail / Outlook** OAuth con tarjetas de acción |
| **Mascota de escritorio** | Físicas propias, estados de ánimo y barra rápida `PetQuickBar` |

> [!TIP]
> Al minimizar se conservan la sesión y las peticiones en curso. El historial ofrece búsqueda, títulos automáticos (hasta 10 sesiones) y borradores.

---

## Instalación

```mermaid
flowchart LR
    A["build.bat<br/>Test · Build · Pack"] --> B["TabOS-extension.zip<br/>GitHub Releases"]
    B --> C["Script en un clic<br/>TabOS-Install.bat"]
    C --> D["Descarga y extrae en<br/>%LOCALAPPDATA%\\BrowserExtensions\\TabOS"]
    D --> E["Copia la ruta y abre<br/>extensiones del navegador"]
```

### Opción 1: Instalador en un clic (Recomendado — sin Git ni Node.js)

1. Descarga [TabOS-Install.bat](../TabOS-Install.bat) (inglés) o [TabOS-一键安装.bat](../TabOS-一键安装.bat) (chino simplificado) y ejecútalo.
2. Descargará y extraerá `TabOS-extension.zip` automáticamente, y abrirá la página de extensiones.
3. Activa el **Modo de desarrollador** → **Cargar descomprimida** → pega con `Ctrl + V` → **Seleccionar carpeta**.

### Opción 2: Instalación manual

1. Descarga **`TabOS-extension.zip`** desde [Releases](https://github.com/AJAYAN14/TabOS/releases/latest) y extráelo (`manifest.json` en la raíz).
2. Abre `chrome://extensions`, activa el **Modo de desarrollador**, pulsa **Cargar descomprimida** y elige la carpeta.

> [!NOTE]
> Se distribuye únicamente en GitHub Releases (no en Chrome Web Store). Para actualizar, vuelve a ejecutar el script.

---

## Más detalles

<details>
<summary><strong>Desarrollo local, pruebas y compilación</strong></summary>

<br />

```bash
npm install
npm run dev
npm test
npm run build
```

En Windows, `build.bat` ejecuta pruebas, compilación y genera `TabOS-extension.zip`.

</details>

<details>
<summary><strong>Stack técnico</strong></summary>

<br />

| Capa | Tecnologías |
| :--- | :--- |
| Frontend | React 19 + TypeScript 5.7 |
| Build | Vite 6 (UI y Service Worker MV3) |
| Estilos y animación | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| Estado y arrastre | Zustand · `@dnd-kit/core` |
| Iconos y pruebas | `lucide-react` · Vitest |

</details>

---

## Versión y aviso

- **Última versión**: `v1.2.0`
- **Archivo oficial**: `TabOS-extension.zip` (`https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`)
- **Desarrollo con IA**: Todo el código y la documentación fueron escritos por modelos **Gemini** en **Antigravity**.
- **Marcas**: Sin afiliación con Apple Inc. ni xAI; macOS, iPadOS y Grok Bot se mencionan solo como inspiración.
