#include <iostream>
#include <vector>
#include <string>
using namespace std;
struct Process {
    string name;
    int arrival_time = 0;
    int service_time = 0;
    int finish_time = 0;
    int turnaround_time = 0;
    int waiting_time = 0;
};

static void run_fcfs(vector<Process>& procs, vector<vector<char>>& timeline, int last_instant) {
  int clock =  0;
  for (size_t i = 0; i < procs.size(); ++i) {
    Process& p = procs[i];
    if (clock < p.arrival_time)
      clock = p.arrival_time;
    int start = clock;

    for (int t = start; t < start + p.service_time; ++t) {
      timeline[t][i] = '*';
    }
    p.finish_time = start + p.service_time;
    p.turnaround_time = p.finish_time - p.arrival_time;
    p.waiting_time = p.turnaround_time - p.service_time;
    clock = p.finish_time;
  }

  for (size_t i = 0; i < procs.size(); ++i) {
    for (int t = procs[i].arrival_time; t < procs[i].finish_time && t < last_instant; ++t) {
      if (timeline[t][i] != '*')
        timeline[t][i] = '.';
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
    run_fcfs(procs, timeline, last_instant);

    cout << "FCFS\n";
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