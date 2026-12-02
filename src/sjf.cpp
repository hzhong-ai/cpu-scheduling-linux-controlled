#include <iostream>
#include <vector>
#include <queue>
#include <string>
#include "../lib/process.h"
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

int main() {
    vector<Process> procs = {
        {"P1", 0, 5},
        {"P2", 1, 3},
        {"P3", 2, 8},
        {"P4", 3, 2}
    };

    run_sjf(procs);

    cout << "Shortest Job First (Non-preemptive)\n";
    cout << "Proceso   Llegada   Rafaga   Fin   TAT   Espera\n";
    double sum_wait = 0.0;
    for (const auto& p : procs) {
        cout << p.name << "        "
             << p.arrival_time << "         "
             << p.service_time << "        "
             << p.finish_time << "     "
             << p.turnaround_time << "     "
             << p.waiting_time << "\n";
        sum_wait += p.waiting_time;
    }
    cout << "\nTiempo de espera promedio: " << (sum_wait / procs.size()) << "\n";

    return 0;
}
