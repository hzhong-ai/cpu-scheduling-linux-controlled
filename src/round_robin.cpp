#include <iostream>
#include <vector>
#include <queue>
#include <string>

using namespace std;

#define QUANTUM 3

struct Process {
    string name;
    int arrival_time = 0;
    int service_time = 0;
    int finish_time = 0;
    int turnaround_time = 0;
    int waiting_time = 0;
};

static void run_round_robin(vector<Process>& procs, int quantum, vector<vector<char>>& timeline, int last_instant) {
    queue<int> ready;
    vector<int> remaining(procs.size(), 0);
    for (size_t i = 0; i < procs.size(); ++i) {
        remaining[i] = procs[i].service_time;
    }

    int j = 0;
    int n = static_cast<int>(procs.size());
    while (j < n && procs[j].arrival_time == 0) {
        ready.push(j++);
    }

    int q_left = quantum;
    for (int t = 0; t < last_instant; ++t) {
        if (!ready.empty()) {
            int idx = ready.front();
            remaining[idx]--;
            q_left--;
            timeline[t][idx] = '*';

            while (j < n && procs[j].arrival_time == t + 1) {
                ready.push(j++);
            }

            if (remaining[idx] == 0) {
                procs[idx].finish_time = t + 1;
                procs[idx].turnaround_time = procs[idx].finish_time - procs[idx].arrival_time;
                procs[idx].waiting_time = procs[idx].turnaround_time - procs[idx].service_time;
                ready.pop();
                q_left = quantum;
            } else if (q_left == 0) {
                ready.pop();
                ready.push(idx);
                q_left = quantum;
            }
        } else {
            while (j < n && procs[j].arrival_time == t + 1) {
                ready.push(j++);
            }
        }
    }

    for (size_t i = 0; i < procs.size(); ++i) {
        for (int t = procs[i].arrival_time; t < procs[i].finish_time && t < last_instant; ++t) {
            if (timeline[t][i] != '*') timeline[t][i] = '.';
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

    int last_instant = 0;
    for (const auto& p : procs) {
        int start = (last_instant > p.arrival_time) ? last_instant : p.arrival_time;
        last_instant = start + p.service_time;
    }

    vector<vector<char>> timeline(last_instant, vector<char>(procs.size(), ' '));
    run_round_robin(procs, QUANTUM, timeline, last_instant);

    cout << "Round Robin (Q=" << QUANTUM << ")\n";
    cout << "Proceso\tLlegada\tRafaga\tFin\tTAT\tEspera\n";
    double sum_wait = 0.0;
    for (const auto& p : procs) {
        cout << p.name << "\t" << p.arrival_time << "\t" << p.service_time << "\t"
             << p.finish_time << "\t" << p.turnaround_time << "\t" << p.waiting_time << "\n";
        sum_wait += p.waiting_time;
    }
    cout << "Tiempo de espera promedio: " << (sum_wait / procs.size()) << "\n\n";

    cout << "Timeline ('*' = ejecutando, '.' = esperando)\n";
    for (size_t i = 0; i < procs.size(); ++i) {
        cout << procs[i].name << " |";
        for (int t = 0; t < last_instant; ++t) {
            cout << timeline[t][i];
        }
        cout << "|\n";
    }
    return 0;
}
