#include <iostream>
#include <iomanip>
#include <vector>
#include <queue>
#include <string>
#include "../lib/process.h"
#include "../lib/parser.h"
using namespace std;

struct SjfOrder {
    const vector<Process>& procs;
    bool operator()(int a, int b) const {
        if (procs[a].service_time != procs[b].service_time) {
            return procs[a].service_time > procs[b].service_time;
        }
        if (procs[a].arrival_time != procs[b].arrival_time) {
            return procs[a].arrival_time > procs[b].arrival_time;
        }
        return a > b;
    }
};

static void run_sjf(vector<Process>& procs) {
    int n = static_cast<int>(procs.size());
    if (n == 0) return;

    priority_queue<int, vector<int>, SjfOrder> ready(SjfOrder{procs});

    int j = 0;
    int t = 0;
    int completed = 0;
    int current = -1;
    int remaining = 0;

    while (completed < n) {
        while (j < n && procs[j].arrival_time <= t) {
            ready.push(j++);
        }

        if (current == -1) {
            if (!ready.empty()) {
                current = ready.top();
                ready.pop();
                remaining = procs[current].service_time;
            } else {
                if (j < n && t < procs[j].arrival_time) {
                    t = procs[j].arrival_time;
                } else {
                    ++t;
                }
                continue;
            }
        }

        --remaining;
        ++t;

        if (remaining == 0) {
            procs[current].finish_time = t;
            procs[current].turnaround_time = procs[current].finish_time - procs[current].arrival_time;
            procs[current].waiting_time = procs[current].turnaround_time - procs[current].service_time;
            ++completed;
            current = -1;
        }
    }
}

int main(int argc, char* argv[]) {
    vector<Process> procs = parse_processes(argc, argv);
    if (procs.empty()) {
        cerr << "No se encontraron procesos reales validos en /proc.\n";
        return 1;
    }

    run_sjf(procs);

    cout << "Shortest Job First (Non-preemptive)\n";
    cout << left << setw(9) << "PID" << setw(17) << "Proceso"
         << setw(9) << "Llegada" << setw(9) << "Rafaga"
         << setw(7) << "Fin" << setw(7) << "TAT" << "Espera\n";
    double sum_wait = 0.0;
    for (const auto& p : procs) {
        cout << left << setw(9) << p.pid << setw(17) << p.name
             << setw(9) << p.arrival_time << setw(9) << p.service_time
             << setw(7) << p.finish_time << setw(7) << p.turnaround_time
             << p.waiting_time << "\n";
        sum_wait += p.waiting_time;
    }
    cout << "\nTiempo de espera promedio: " << (sum_wait / procs.size()) << "\n";

    return 0;
}
