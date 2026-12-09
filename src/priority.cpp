#include <iostream>
#include <vector>
#include <algorithm>
#include <string>
#include "../lib/process.h"

using namespace std;

static void run_priority(vector<Process>& procs, int threshold, int step){
    int n = static_cast<int>(procs.size());
    vector<int> espera(n, 0);

    for (int i = 0; i < n; ++i) {
        procs[i].finish_time = -1;
    }

    int completed = 0;
    int current_time = 0;

    while (completed < n) {
        int idx = -1;
        for (int i = 0; i < n; ++i) {
            if (procs[i].finish_time == -1 && procs[i].arrival_time <= current_time) {
                if (idx == -1 ||
                    procs[i].priority < procs[idx].priority ||
                    (procs[i].priority == procs[idx].priority &&
                     procs[i].arrival_time < procs[idx].arrival_time)) {
                    idx = i;
                }
            }
        }

        if (idx == -1) {
            current_time++;
            continue;
        }
        for (int t = 0; t < procs[idx].service_time; ++t) {
            current_time++;
            for (int i = 0; i < n; ++i) {
                if (i != idx && procs[i].finish_time == -1 && procs[i].arrival_time < current_time) {
                    espera[i]++;
                    if (threshold > 0 && espera[i] == threshold) {
                        espera[i] = 0;
                        procs[i].priority -= step;
                        if (procs[i].priority < 0) {
                            procs[i].priority = 0;
                        }
                    }
                }
            }
        }
        procs[idx].finish_time = current_time;
        procs[idx].turnaround_time = procs[idx].finish_time - procs[idx].arrival_time;
        procs[idx].waiting_time = procs[idx].turnaround_time - procs[idx].service_time;
        completed++;
    }
}

int main() {
    vector<Process> procs = {
        {"P1", 0, 5},
        {"P2", 1, 3},
        {"P3", 2, 8},
        {"P4", 3, 2}
    };
    procs[0].priority = 5;
    procs[1].priority = 6;
    procs[2].priority = 1;
    procs[3].priority = 2;

    int threshold = 3;
    int step = 1;
    
    run_priority(procs, threshold, step);
    cout << "Priority Non-Preemptive: (THRESHOLD=" << threshold << ", STEP: " << step << ")\n";
    cout << "Proceso   Llegada   Prioridad  Rafaga   Fin   TAT   Espera\n";
    
    double sum_wait = 0.0;
    for (const auto& p : procs) {
        cout << p.name << "        "
             << p.arrival_time << "         "
             << p.priority << "         "
             << p.service_time << "        "
             << p.finish_time << "     "
             << p.turnaround_time << "     "
             << p.waiting_time << "\n";
        sum_wait += p.waiting_time;
    }
    cout << "\nTiempo de espera promedio: " << (sum_wait / procs.size()) << "\n";

    return 0;
}
