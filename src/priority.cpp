#include <iostream>
#include <vector>
#include <algorithm>
#include <string>
#include "../lib/process.h"

using namespace std;

struct Priority_Process{
    Process proc;
    int initial_priority = 0;
    int current_priority = 0;
    int remaining;
    int ticks = 0;
    int last_ready = 0;

};


static void run_priority(vector<Priority_Process>& procs, int threshold, int step, int last_instant){
    vector<int> ready; 
    int n = static_cast<int>(procs.size());

    for (int i = 0; i < n; ++i) {
        procs[i].current_priority = procs[i].initial_priority;
        procs[i].remaining = procs[i].proc.service_time;
    }

    int j = 0;
   while (j < n && procs[j].proc.arrival_time == 0) {
        procs[j].last_ready = 0;
        ready.push_back(j++);
    }
    
   bool occupied = false;
   for (int t = 0; t < last_instant; ++t) {
        if (!ready.empty()) {
            if(!occupied){
                sort(ready.begin(), ready.end(), [&](int a, int b) {
                    if (procs[a].current_priority != procs[b].current_priority) {
                        return procs[a].current_priority < procs[b].current_priority;
                    }
                    if (procs[a].last_ready != procs[b].last_ready) {
                        return procs[a].last_ready < procs[b].last_ready; 
                    }
                    return a < b;
                });
                occupied = true;
            }
            int idx = ready[0]; 
            procs[idx].remaining--;
            procs[idx].ticks = 0;

            for (size_t i = 1; i < ready.size(); ++i) {
                int w = ready[i];
                procs[w].ticks++;
                if (procs[w].ticks >= threshold) {
                    procs[w].current_priority -= step;
                    if (procs[w].current_priority < 0) {
                        procs[w].current_priority = 0;
                    }
                    procs[w].ticks = 0;
                }
            }

            while (j < n && procs[j].proc.arrival_time == t + 1) {
                procs[j].last_ready = t + 1;
                ready.push_back(j++);
            }

            if (procs[idx].remaining == 0) {
                procs[idx].proc.finish_time = t + 1;
                procs[idx].proc.turnaround_time = procs[idx].proc.finish_time - procs[idx].proc.arrival_time;
                procs[idx].proc.waiting_time = procs[idx].proc.turnaround_time - procs[idx].proc.service_time;
                ready.erase(ready.begin());
                occupied = false;
            }
        } else {
            while (j < n && procs[j].proc.arrival_time == t + 1) {
                procs[j].last_ready = t + 1;
                ready.push_back(j++);
            }
        }
    }
}

int main() {
    vector<Priority_Process> procs = {
        {{"P1", 0, 5}, 5},
        {{"P2", 1, 3}, 6},
        {{"P3", 2, 8}, 1},
        {{"P4", 3, 2}, 2}
    };

    int last_instant = 0;
    for (const auto& p : procs) {
        int start = (last_instant > p.proc.arrival_time) ? last_instant : p.proc.arrival_time;
        last_instant = start + p.proc.service_time;
    }

    int threshold = 3;
    int step = 1;
    
    run_priority(procs, threshold, step, last_instant);
    cout << "Priority Non-Preemptive: (THRESHOLD=" << threshold << ", STEP: " << step << ")\n";
    cout << "Proceso   Llegada   Prioridad  Rafaga   Fin   TAT   Espera\n";
    
    double sum_wait = 0.0;
    for (const auto& p : procs) {
        cout << p.proc.name << "        "
             << p.proc.arrival_time << "         "
             << p.initial_priority << "         "
             << p.proc.service_time << "         "
             << p.proc.finish_time << "       "
             << p.proc.turnaround_time << "       "
             << p.proc.waiting_time << "\n";
        sum_wait += p.proc.waiting_time;
    }
    cout << "\nTiempo de espera promedio: " << (sum_wait / procs.size()) << "\n";

    return 0;
}
