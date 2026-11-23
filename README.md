# CPU Scheduling Algorithms (Modular C++ with Controlled Linux Environment)

A modular, production-grade C++ implementation of fundamental CPU scheduling algorithms, designed for Operating Systems courses and research. This project features a clean architecture with separate header and source files for each scheduler, benchmark test case compatibility, and an active **Controlled Linux Process Environment** using POSIX signals (`SIGSTOP`/`SIGCONT`) and kernel `/proc` inspection.

---

## Table of Contents
- [Implemented Algorithms](#implemented-algorithms)
  - [1. First-Come, First-Served (FCFS)](#1-first-come-first-served-fcfs)
  - [2. Priority Queue with Aging](#2-priority-queue-with-aging)
  - [3. Queue (Round Robin - RR)](#3-queue-round-robin---rr)
  - [4. Lottery Scheduling](#4-lottery-scheduling)
- [Project Architecture](#project-architecture)
- [Controlled Linux OS Process Environment](#controlled-linux-os-process-environment)
- [Compilation and Build](#compilation-and-build)
- [Usage Instructions](#usage-instructions)
  - [Mode 1: Automated Testcase Simulation](#mode-1-automated-testcase-simulation)
  - [Mode 2: Controlled Linux Process Dispatcher](#mode-2-controlled-linux-process-dispatcher)
- [Input & Output Specification](#input--output-specification)
- [Automated Verification](#automated-verification)

---

## Implemented Algorithms

### 1. First-Come, First-Served (FCFS)
* **File:** `include/fcfs.h`, `src/fcfs.cpp`
* **Type:** Non-preemptive.
* **Mechanism:** Dispatches processes in strict order of arrival in the ready queue. Serves as a deterministic baseline to illustrate the **Convoy Effect**.

### 2. Priority Queue with Aging
* **File:** `include/priority.h`, `src/priority.cpp`
* **Type:** Preemptive / Dynamic Priority.
* **Mechanism:** Highest-priority tasks execute first. Implements deterministic **Aging** where waiting processes gain priority over time, mathematically eradicating **Starvation**.

### 3. Queue (Round Robin - RR)
* **File:** `include/queue_scheduler.h`, `src/queue_scheduler.cpp`
* **Type:** Preemptive circular queue.
* **Mechanism:** Assigns fixed time slices (Quantum $q$) to processes in a FIFO queue. Maximizes interactive response time.

### 4. Lottery Scheduling
* **File:** `include/lottery.h`, `src/lottery.cpp`
* **Type:** Proportional-Share Randomized (Carl Waldspurger & William Weihl, MIT / OSTEP Ch. 9).
* **Mechanism:** Each process is assigned an allocation of lottery tickets. On every scheduling turn, a winning ticket is drawn at random ($\text{ticket} = \text{rand}() \pmod{\text{Total Tickets}}$), and the ticket holder is granted the CPU slice. Demonstrates probabilistic fair-share scheduling without static priority inversions.

---

## Project Architecture

```
cpu-scheduling-linux/
├── Makefile                # Standard build file
├── CMakeLists.txt          # Modern CMake configuration
├── README.md               # Complete documentation
├── include/
│   ├── process.h           # Process data structure
│   ├── scheduler.h         # Abstract base scheduler class
│   ├── fcfs.h              # FCFS header
│   ├── priority.h          # Priority with aging header
│   ├── queue_scheduler.h   # Queue / Round Robin header
│   ├── lottery.h           # Lottery scheduling header
│   ├── linux_controller.h  # Controlled Linux OS environment header
│   └── parser.h            # Input stream parsing utilities
├── src/
│   ├── process.cpp         # Process implementation
│   ├── scheduler.cpp       # Base timeline & stats formatting
│   ├── fcfs.cpp            # FCFS implementation
│   ├── priority.cpp        # Priority implementation
│   ├── queue_scheduler.cpp # Queue / Round Robin implementation
│   ├── lottery.cpp         # Lottery scheduling implementation
│   ├── linux_controller.cpp# fork(), SIGSTOP/SIGCONT & /proc tracking
│   ├── parser.cpp          # Testcase parsing implementation
│   └── main.cpp            # Main driver and CLI handler
└── testcases/              # Input test files and benchmarks
```

---

## Controlled Linux OS Process Environment

Unlike typical academic projects that only simulate time mathematically, this project includes a **Real Linux Process Orchestrator** (`LinuxController`):

1. **Child Process Creation:** Spawns real OS child processes using `fork()`.
2. **Immediate Synchronization:** Child processes immediately self-suspend via `raise(SIGSTOP)`.
3. **User-Space Kernel Dispatcher:**
   - The scheduler selects which process runs based on the chosen algorithm (**FCFS**, **Priority**, **Queue**, or **Lottery**).
   - Wakes up the target process using `kill(pid, SIGCONT)`.
   - Allows it to run for the configured quantum ($q$ ms).
   - Suspends the process back into sleep with `kill(pid, SIGSTOP)`.
4. **Real Kernel Metrics:** Directly queries `/proc/[pid]/stat` after each slice to verify actual kernel ticks consumed (`utime` + `stime`).
5. **Clean Termination:** Reaps all worker processes with `SIGKILL` and `waitpid()`.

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

### Mode 1: Automated Testcase Simulation

Feed any test case directly through standard input:

```bash
# Timeline Trace mode:
./scheduler < testcases/01a-input.txt

# Statistics Summary table:
./scheduler < testcases/01b-input.txt

# Lottery Scheduling testcase:
./scheduler < testcases/lottery_input.txt
```

### Mode 2: Controlled Linux Process Dispatcher

Execute real Linux worker processes controlled by the selected scheduling algorithm:

```bash
# Run real Linux processes under Lottery Scheduling:
./scheduler --controlled-env Lottery

# Run under Round Robin Queue:
./scheduler --controlled-env Queue

# Run under Priority Queue:
./scheduler --controlled-env Priority

# Run under FCFS:
./scheduler --controlled-env FCFS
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

Run built-in test suite:
```bash
make test
```
