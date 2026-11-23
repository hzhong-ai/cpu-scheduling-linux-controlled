# CPU Scheduling Algorithms (Modular C++ Edition)

A modular C++ implementation of fundamental CPU scheduling algorithms, designed for Operating Systems courses, research, and benchmarking. The codebase features a clean separation of concerns, with each scheduler implemented in dedicated header and source files, full benchmark compatibility, and comprehensive empirical performance metrics.

---

## Table of Contents
- [Implemented Algorithms](#implemented-algorithms)
  - [1. First-Come, First-Served (FCFS)](#1-first-come-first-served-fcfs)
  - [2. Priority Queue with Aging](#2-priority-queue-with-aging)
  - [3. Queue (Round Robin - RR)](#3-queue-round-robin---rr)
  - [4. Lottery Scheduling](#4-lottery-scheduling)
- [Project Architecture](#project-architecture)
- [Guía de Uso Práctica (PDF)](#guía-de-uso-práctica-pdf)
- [Compilation and Build](#compilation-and-build)
- [Usage Instructions](#usage-instructions)
- [Input & Output Specification](#input--output-specification)
- [Automated Verification](#automated-verification)

---

## Implemented Algorithms

### 1. First-Come, First-Served (FCFS)
* **Header / Source:** `include/fcfs.h`, `src/fcfs.cpp`
* **Type:** Non-preemptive.
* **Mechanism:** Dispatches processes in strict order of arrival in the ready queue. Serves as a deterministic baseline to illustrate the **Convoy Effect**.

### 2. Priority Queue with Aging
* **Header / Source:** `include/priority.h`, `src/priority.cpp`
* **Type:** Preemptive / Dynamic Priority.
* **Mechanism:** Highest-priority tasks execute first. Implements deterministic **Aging** where waiting processes gain priority over time, mathematically eradicating **Starvation**.

### 3. Queue (Round Robin - RR)
* **Header / Source:** `include/queue_scheduler.h`, `src/queue_scheduler.cpp`
* **Type:** Preemptive circular queue.
* **Mechanism:** Assigns fixed time slices (Quantum $q$) to processes in a FIFO queue. Maximizes interactive response time.

### 4. Lottery Scheduling
* **Header / Source:** `include/lottery.h`, `src/lottery.cpp`
* **Type:** Proportional-Share Randomized (Carl Waldspurger & William Weihl, MIT / OSTEP Ch. 9).
* **Mechanism:** Each process is assigned an allocation of lottery tickets. On every scheduling turn, a winning ticket is drawn at random ($\text{ticket} = \text{rand}() \pmod{\text{Total Tickets}}$), and the ticket holder is granted the CPU slice. Demonstrates probabilistic fair-share scheduling without static priority inversions.

---

## Project Architecture

```
cpu-scheduling-linux/
├── Makefile                # Build automation with make
├── CMakeLists.txt          # Modern CMake build configuration
├── README.md               # Project documentation
├── Guia_de_Uso_Planificadores_CPU.pdf # Guía de uso práctica paso a paso (B&W)
├── include/
│   ├── process.h           # Process data structure
│   ├── scheduler.h         # Abstract base scheduler class
│   ├── fcfs.h              # FCFS header
│   ├── priority.h          # Priority with aging header
│   ├── queue_scheduler.h   # Queue / Round Robin header
│   ├── lottery.h           # Lottery scheduling header
│   └── parser.h            # Input stream parsing utilities
├── src/
│   ├── process.cpp         # Process implementation
│   ├── scheduler.cpp       # Base timeline & stats formatting
│   ├── fcfs.cpp            # FCFS implementation
│   ├── priority.cpp        # Priority implementation
│   ├── queue_scheduler.cpp # Queue / Round Robin implementation
│   ├── lottery.cpp         # Lottery scheduling implementation
│   ├── parser.cpp          # Testcase parsing implementation
│   └── main.cpp            # Main driver and CLI handler
└── testcases/              # Input test files and benchmarks
```

---

## Guía de Uso Práctica (PDF)

Una guía completa y práctica de uso paso a paso en español está incluida en el repositorio:
* **Archivo PDF:** `Guia_de_Uso_Planificadores_CPU.pdf`
* Contiene instrucciones de compilación, sintaxis de archivos de entrada, explicación de los 4 algoritmos, interpretación del Diagrama de Gantt ASCII (`*` y `.`), métricas numéricas y resolución de problemas comunes.

---

## Compilation and Build

### Using Make (Recommended):
```bash
make clean && make
```

### Using CMake:
```bash
mkdir -p build && cd build
cmake ..
make
```

---

## Usage Instructions

Feed any test case directly through standard input:

```bash
# Timeline Trace mode:
./scheduler < testcases/01a-input.txt

# Statistics Summary table:
./scheduler < testcases/01b-input.txt

# Round Robin Queue testcase:
./scheduler < testcases/02a-input.txt

# Lottery Scheduling testcase:
./scheduler < testcases/lottery_input.txt
```

---

## Input & Output Specification

### Input Format:
```text
<operation> <algorithm_id-quantum> <last_instant> <process_count>
<process_name>,<arrival_time>,<service_time>[,<priority>,<tickets>]
```

Supported algorithm identifiers:
* `1`: FCFS
* `2-<q>`: Queue (Round Robin with quantum $q$)
* `8-<q>`: Priority Queue with Aging
* `9-<q>`: Lottery Scheduling with quantum $q$

### Sample Stats Output:
```text
FCFS
Process    |  A  |  B  |  C  |  D  |  E  |
Arrival    |  0  |  2  |  4  |  6  |  8  |
Service    |  3  |  6  |  4  |  5  |  2  | Mean|
Finish     |  3  |  9  | 13  | 18  | 20  |-----|
Turnaround |  3  |  7  |  9  | 12  | 12  | 8.60|
NormTurn   | 1.00| 1.17| 2.25| 2.40| 6.00| 2.56|
```

### Sample Timeline Trace Output:
```text
FCFS  0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 
------------------------------------------------
A     |*|*|*| | | | | | | | | | | | | | | | | | 
B     | | |.|*|*|*|*|*|*| | | | | | | | | | | | 
C     | | | | |.|.|.|.|.|*|*|*|*| | | | | | | | 
D     | | | | | | |.|.|.|.|.|.|.|*|*|*|*|*| | | 
E     | | | | | | | | |.|.|.|.|.|.|.|.|.|.|*|*| 
------------------------------------------------
```

---

## Automated Verification

Run the built-in test suite:
```bash
make test
```
