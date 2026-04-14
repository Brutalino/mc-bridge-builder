# MCBridge Builder

Generatore visuale di ponti per Minecraft con curve catenarie/paraboliche, voxelizzazione via programmazione dinamica e anteprima 3D interattiva.

## Quick start

```bash
npm install
npx serve .
```

Apri `http://localhost:3000` nel browser. I campi sono pre-compilati con un ponte di esempio (20 blocchi, Y=64) — clicca **Generate Bridge** per vederlo subito.

## Uso

### 1. Definisci gli endpoint

Il ponte e definito da 4 punti: 2 per lato (A1/A2 e B1/B2). La distanza tra A1-A2 determina la larghezza lato A, B1-B2 lato B.

### 2. Configura la curva

| Parametro | Valori | Descrizione |
|-----------|--------|-------------|
| Curve Type | `Convex (catenary)` / `Concave (parabolic arch)` | Convex = ponte sospeso (sale al centro). Concave = arco con piloni sotto il piano |
| Sag ratio | `0.1` – `0.5` | Rapporto tra freccia della curva e lunghezza del ponte |

### 3. Scegli la block palette

| Blocco | Altezza | Abilitato di default |
|--------|---------|---------------------|
| Full block | 1.0 | Si (sempre attivo) |
| Slab | 0.5 | No |
| Stair | 0.5 | No |
| Trapdoor | 0.1875 (3/16) | No |

Abilitare slab/stair/trapdoor permette curve piu morbide — il solver DP trova la combinazione di blocchi che minimizza l'errore rispetto alla curva ideale, con vincolo di camminabilita (max 1 blocco di dislivello tra colonne adiacenti).

### 4. Esporta

Clicca **Export CSV** per scaricare `bridge-blocks.csv`:

```csv
x,y,z,block_type,orientation
0,64,0,full,none
1,64,0,slab,bottom
2,64,0,stair,bottom:east
```

Il campo `orientation` usa il formato `placement` o `placement:facing`.

## Esempi

**Ponte piatto 20x5, Y=64 (valori di default)**

```
Endpoint A: (0, 64, 0) — (0, 64, 4)
Endpoint B: (20, 64, 0) — (20, 64, 4)
Curve: Convex, Sag: 0.2
Palette: Full block only
```

Risultato: ponte rettilineo di soli blocchi pieni, 5 blocchi di larghezza.

**Ponte in salita con slab**

```
Endpoint A: (0, 60, 0) — (0, 60, 3)
Endpoint B: (15, 65, 0) — (15, 65, 3)
Curve: Convex, Sag: 0.15
Palette: Full + Slab
```

Il solver usa slab per creare transizioni di mezzo blocco lungo la salita.

**Arco con piloni**

```
Endpoint A: (0, 70, 0) — (0, 70, 4)
Endpoint B: (25, 70, 0) — (25, 70, 4)
Curve: Concave, Sag: 0.3
Palette: Full + Slab
```

Piano di calpestio piatto con arco parabolico di supporto sotto il ponte.

## Visualizzazione

- **Viewport 3D** (Three.js): camera orbitale, hover sui blocchi mostra coordinate e tipo
- **Viewport 2D**: vista laterale slice-per-slice lungo l'asse Z, navigabile con le frecce

## Come funziona

1. **Bridge math** — calcola asse centrale, span e angolo dai 4 punti; genera il profilo altimetrico con catenary (Newton-Raphson per il parametro `a`) o parabola
2. **Rasterizzazione** — proietta il rettangolo ruotato del ponte sulla griglia MC e identifica le celle occupate
3. **Voxelizzazione DP** — per ogni colonna lungo l'asse, la programmazione dinamica trova lo stack di blocchi (max 3) che minimizza l'errore dalla curva ideale, con vincolo di adiacenza ≤ 1.0 blocco
4. **Diagonal widening** — riempie i gap nei bordi a zig-zag dei ponti diagonali

## Test

```bash
npx vitest run
```

```
 Test Files  4 passed (4)
      Tests  67 passed (67)
```

## License

MIT
