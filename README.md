# Planificadores de CPU en Linux (`/proc`)

Trabajo Final del curso **Sistemas Operativos (2026-B · Grupo A)** — UNSA EPCC.  
Implementa **cinco planificadores de CPU en C++17** alimentados directamente con procesos reales desde `/proc/<pid>/stat`, acompañados de una prueba de hilos (`bench.cpp`) y la interfaz web local **CPU Scheduler Studio** (Node.js sin dependencias externas + Apache ECharts).

---

## 1. Planificadores y módulos implementados

| Planificador | Archivo | Binario | Política y detalle | Rol |
| :--- | :--- | :--- | :--- | :--- |
| **Round Robin** | `src/round_robin.cpp` | `build/rr` | Cola FIFO circular apropiativa (`QUANTUM = 3`) | Obligatorio |
| **FCFS** | `src/fcfs.cpp` | `build/fcfs` | Orden estricto de llegada + `Timeline` ASCII | Clásico |
| **SJF** | `src/sjf.cpp` | `build/sjf` | Min-Heap (`std::priority_queue`) por menor ráfaga | Clásico |
| **Prioridad + Aging** | `src/priority.cpp` | `build/priority` | No apropiativo por prioridad (`nice + 20`); *aging* `THRESHOLD=3, STEP=1` | Extensión |
| **Lottery Scheduling** | `src/lottery.cpp` | `build/lottery` | Boletos `[1..100]` sorteados con `std::mt19937` (`QUANTUM = 3`) | Investigado |

- **`lib/process.h`**: estructura compartida `Process` (`name`, `arrival_time`, `service_time`, `finish_time`, `turnaround_time`, `waiting_time`, `pid`, `priority`).
- **`lib/parser.h`**: lectura nativa de `/proc/<pid>/stat` (`read_proc_stat`), filtrado de procesos muertos/zombies (`Z`/`X`) e hilos del kernel (`ppid == 2`), orden cronológico por `starttime` (`0..n-1`) y normalización de `utime + stime` al rango `[1..10]`.
- **`bench.cpp`**: prueba de concurrencia con tres hilos `std::thread` que mide tiempos reales en milisegundos.

---

## 2. Requisitos del sistema

- **Linux** con `/proc` montado
- **`g++`** con soporte C++17 y **GNU Make** (`make`)
- **Node.js** (solo para ejecutar `ui/server.mjs`; **no requiere `npm install`**)
- Utilidades estándar recomendadas para pruebas en vivo: `taskset`, `nice`, `pidof` y `python3`

---

## 3. Guía rápida de compilación y ejecución (Terminal)

### 3.1. Compilar los 5 planificadores
```bash
make all
```
*(Genera los ejecutables en `build/rr`, `build/fcfs`, `build/sjf`, `build/priority` y `build/lottery` con `-std=c++17 -O2 -Wall -Wextra -Ilib`. Para limpiar binarios temporales usa `make clean`.)*

### 3.2. Ejecutar sobre procesos reales de Linux (`/proc`)

1. **Modo automático** (escanea `/proc` y toma los 5 procesos de usuario más activos):
   ```bash
   ./build/rr
   ./build/fcfs
   ./build/sjf
   ./build/priority
   ./build/lottery
   ```

2. **Pasando PIDs reales específicos** (por argumentos, `--pids` o tubería `stdin`):
   ```bash
   ./build/rr 1465 7620
   ./build/sjf --pids 1465,7620
   pidof python3 | ./build/lottery
   ```

3. **Aislado en un único núcleo CPU con `taskset`**:
   ```bash
   taskset -c 1 ./build/rr
   taskset -c 1 ./build/priority 1465 7620
   ```

4. **Ejecutar el benchmark de hilos + Round Robin (`bench.cpp`)**:
   ```bash
   make bench
   ```

---

## 4. Ejecutar la interfaz visual (`CPU Scheduler Studio`)

La interfaz web ejecuta directamente los binarios compilados en `build/` (no simula algoritmos en JavaScript):

```bash
make all
node ui/server.mjs
```

Luego abre en tu navegador: **`http://127.0.0.1:3030`**

### Vistas disponibles en la interfaz
1. **`1 · Simulación y Nodos`**: grafo interactivo (`Procesos → Planificador C++ → Turnos`), colas `READY / CPU CORE / TERMINADOS` paso a paso, fórmulas `TAT` y `Espera` al hacer clic, diagrama de Gantt + carriles, `Test Convoy`, `+ Carga CPU` y control `SIGSTOP`/`SIGCONT`.
2. **`2 · Comparativa (5)`**: ejecuta la misma entrada real de Linux en los 5 binarios y compara espera promedio, TAT, switches y equidad de Jain en gráficos Apache ECharts.
3. **`3 · Linux /proc y Tests`**: buscador en vivo de `/proc/<pid>/stat` y suite automática (`Compilación C++17`, 5 planificadores con `/proc` real y manejo de PID inexistente `9999999`).
4. **`4 · Rúbrica UNSA`**: resumen frente a los criterios del trabajo, salida `stdout` exacta y exportación de resultados en `.TXT`, `.CSV` y `.MD`.

---

## 5. Estructura del repositorio

```text
├── lib/           # Estructura Process y parser nativo de /proc/<pid>/stat
├── src/           # Código fuente C++17 de los 5 planificadores
├── ui/            # Backend Node.js (server.mjs) + frontend web y ECharts local
├── bench.cpp      # Prueba paralela de hilos std::thread
└── Makefile       # Reglas all, bench y clean
```
