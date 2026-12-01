#include <iostream>
#include <vector>
#include <algorithm>
#include <string>
#include "process.h"

using namespace std;

struct Priority_Process{
    Process proc;
    int initial_priority;
    int current_priority;
    int remaining;
    int ticks = 0;
    int last_ready = 0;

};


static void run_priority(vector<Process>& procs, int threshold, int step, int last_instant) {
    (void);
}

int main() {
    vector<Process> procs = {
        {"P1", 0, 5},
        {"P2", 1, 3},
        {"P3", 2, 8},
        {"P4", 3, 2}
    };

    int last_instant = 0;
    for (const auto& p : procs) {
        int start = (last_instant > p.arrival_time) ? last_instant : p.arrival_time;
        last_instant = start + p.service_time;
    }


    cout << "Priority Preemptive: (THRESHOLD=" << THRESHOLD << ", STEP: " << STEP << ")\n;
    cout << "Proceso   Llegada   Prioridad  Rafaga   Fin   TAT   Espera\n";
    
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
