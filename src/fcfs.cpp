#include <iostream>
#include <iomanip>
#include <vector>
#include <string>
#include "../lib/process.h"
#include "../lib/parser.h"
using namespace std;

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

int main(int argc, char* argv[]) {
    vector<Process> procs = parse_processes(argc, argv);
    if (procs.empty()) {
        cerr << "No se encontraron procesos reales validos en /proc.\n";
        return 1;
    }

    int last_instant = 0;
    for (const auto& p : procs) {
        int start = (last_instant > p.arrival_time) ? last_instant : p.arrival_time;
        last_instant = start + p.service_time;
    }

    vector<vector<char>> timeline(last_instant, vector<char>(procs.size(), ' '));
    run_fcfs(procs, timeline, last_instant);

    cout << "FCFS\n";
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
    cout << "Tiempo de espera promedio: " << (sum_wait / procs.size()) << "\n\n";

    cout << "Timeline ('*' = ejecutando, '.' = esperando)\n";
    for (size_t i = 0; i < procs.size(); ++i) {
        cout << left << setw(16) << procs[i].name << " |";
        for (int t = 0; t < last_instant; ++t) {
            cout << timeline[t][i];
        }
        cout << "|\n";
    }
    return 0;
}
