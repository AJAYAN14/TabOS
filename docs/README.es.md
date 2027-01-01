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

# TabOS

**Un panel de Nueva pestaña para Chrome centrado en macOS con toques de iPadOS**

Local-first · Asistente de IA integrado con el escritorio · Doble destino (extensión Chrome MV3 y web estática)

<p>
  <img alt="Version" src="https://img.shields.io/badge/Version-v1.2.0-111111?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=flat-square" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?style=flat-square" />
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4?style=flat-square" />
</p>

<p>
  <a href="https://github.com/AJAYAN14/TabOS/releases/latest">Descargar última versión</a>
  &nbsp;·&nbsp;
  <a href="#instalación">Instalación</a>
  &nbsp;·&nbsp;
  <a href="#funciones-principales">Funciones</a>
  &nbsp;·&nbsp;
  <a href="#desarrollo-local">Desarrollo</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/AJAYAN14/TabOS/issues">Reportar problema</a>
</p>

</div>

---

## Descripción general

**TabOS** es un panel de Nueva pestaña inspirado principalmente en la experiencia de escritorio de **macOS**, combinada con interacciones seleccionadas de **iPadOS**.

- **Enfoque macOS**: ventanas modales de escritorio, controles de semáforo, minimizado con efecto Aladino (Genie), barra lateral plegable, Dock persistente, menús contextuales, atajos configurables y superficies de vidrio esmerilado.
- **Toques de iPadOS**: cuadrícula multipágina con detección de colisiones, carpetas de apps, pilas inteligentes de widgets con vista previa paralela, flujo móvil y esquinas Squircle G3.

> TabOS sigue el enfoque **local-first**: tus datos se almacenan localmente en el navegador sin necesitar una cuenta en la nube. La extensión se distribuye exclusivamente a través de GitHub Releases y no está publicada en Chrome Web Store.

---

## Funciones principales

### 1. Asistente de IA (conectado al escritorio)

Más que un simple chat, el asistente de IA lee el contexto de tu espacio de trabajo y actúa sobre las herramientas locales:

| Área | Detalles |
| :--- | :--- |
| **Varios proveedores** | Perfiles integrados para DeepSeek, Doubao, GLM, Kimi, Mimo, Qwen, Claude, OpenAI, Gemini y APIs compatibles personalizadas, con cambio rápido |
| **Multimodal y adjuntos** | Adjuntos de texto e imagen, ajustados automáticamente según la capacidad de visión del modelo |
| **Contexto del escritorio** | Consulta marcadores, calendario, tareas, hábitos, notas, relojes, calculadora, cuentas atrás, clima, RSS, tiempo de uso y cuentas de correo |
| **Tarjetas de acción editables** | Cada acción sugerida se muestra como una tarjeta modificable antes de confirmar, con opción de **Deshacer en un clic (Undo)** |
| **Herramientas compatibles** | **Calendario**, **Tareas (con lotes)**, **Notas Markdown**, **Reloj / Cuentas atrás**, **Calculadora**, **Marcadores (metadatos automáticos)** y **Gmail / Outlook** |
| **Sesiones y ventanas** | Historial plegable (búsqueda, títulos automáticos, hasta 10 sesiones), guardado de borradores, sugerencias dinámicas y continuidad en segundo plano |

### 2. Mascota de IA de escritorio

Un compañero interactivo (`AiPetCompanion`) en tu nueva pestaña:

- Color, tamaño, nombre y forma de llamarte personalizables;
- Bucle de físicas propio, estados de ánimo y efectos ambientales;
- Barra rápida (`PetQuickBar`) para abrir el asistente o cambiar el fondo de pantalla.

### 3. Escritorio y utilidades integradas

| Categoría | Destacados |
| :--- | :--- |
| **Espacio de trabajo** | Cuadrícula multipágina, Dock, carpetas, búsqueda global, menús contextuales y atajos |
| **Widgets y pilas** | Pilas inteligentes con editor en paralelo y widgets de reloj, clima, calendario, tareas, cuenta atrás y RSS |
| **Aplicaciones integradas** | **Calendario** (con suscripciones), **Tareas estilo Recordatorios**, **Hábitos**, **Cuentas atrás**, **Notas Markdown**, **Calculadora**, **Traductor**, **Clima**, **Lector RSS**, **Reloj mundial** |
| **Correo y ajustes** | OAuth para **Gmail / Outlook** con tarjetas de acción y adjuntos; paneles de cuenta, apariencia, fondo, IA, correo y atajos |
| **Fondos y efectos** | Rotación Bing / Unsplash / local y 8 animaciones Canvas de temporada |
| **Almacenamiento y copias** | `chrome.storage.local` (extensión), `localStorage` (web), `IndexedDB` (imágenes/GIF) e importación/exportación JSON |

---

## Instalación

Compatible con **Google Chrome**, **Microsoft Edge**, **Brave**, **Vivaldi**, **Opera** y otros navegadores basados en Chromium.

### Opción 1: Instalador en un clic (Recomendado — sin Git ni Node.js)

1. Descarga [TabOS-Install.bat](../TabOS-Install.bat) (inglés) o [TabOS-一键安装.bat](../TabOS-一键安装.bat) (chino simplificado).
2. Haz doble clic en el script. Si no detecta archivos locales, descarga automáticamente `TabOS-extension.zip` desde GitHub Releases y lo extrae en:
   ```text
   %LOCALAPPDATA%\BrowserExtensions\TabOS
   ```
3. La ruta se copia al portapapeles y se abre la página de extensiones del navegador.
4. En la primera instalación:
   - Activa el **Modo de desarrollador** (esquina superior derecha)
   - Pulsa **Cargar descomprimida**
   - Pega la ruta con `Ctrl + V` y pulsa **Seleccionar carpeta**

> Para actualizar más adelante, vuelve a ejecutar el script y recarga la extensión en el navegador.

### Opción 2: Instalación manual

1. Descarga **`TabOS-extension.zip`** desde la [página de Releases](https://github.com/AJAYAN14/TabOS/releases/latest).
2. Extráelo en una carpeta fija (`manifest.json` debe quedar en la raíz).
3. Abre `chrome://extensions` (o `edge://extensions`), activa el **Modo de desarrollador**, pulsa **Cargar descomprimida** y elige la carpeta extraída.

---

## Desarrollo local

```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo (web)
npm run dev

# Ejecutar pruebas unitarias (Vitest)
npm test

# Comprobar tipos y compilar (salida en dist/)
npm run build
```

En Windows, `build.bat` ejecuta pruebas, compilación y empaquetado de `TabOS-extension.zip` en un solo paso.

---

## Stack técnico

| Capa | Tecnologías |
| :--- | :--- |
| Frontend | React 19 + TypeScript 5.7 |
| Build | Vite 6 (doble configuración para UI y Service Worker MV3) |
| Estilos y animación | Tailwind CSS v4 · Motion · `@cornerkit/core` |
| Estado y arrastre | Zustand · `@dnd-kit/core` |
| Iconos y pruebas | `lucide-react` · Vitest |

---

## Versión y aviso

- Última versión: **`v1.2.0`**
- Archivo oficial: **`TabOS-extension.zip`**
- Enlace directo: `https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip`
- Todo el código y la documentación han sido escritos por modelos **Gemini** dentro de **Antigravity**.
- TabOS no tiene afiliación con Apple Inc.; macOS e iPadOS se mencionan únicamente como inspiración de diseño e interacción.
