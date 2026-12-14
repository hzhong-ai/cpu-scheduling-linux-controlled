#include <iostream>
#include <iomanip>
#include <vector>
#include <string>
#include <cstdlib>
#include <ctime>
#include <random> // Librería para generar números pseudoaleatorios
#include "../lib/process.h"
#include "../lib/parser.h"
#include <queue>

using namespace std;

#define QUANTUM 3

static int ticketsroll(int min, int max){
  static std::random_device rd;
  static std::mt19937 gen(rd());
  std::uniform_int_distribution<int> dist(min, max);
  return dist(gen);
}

static void reroll(int &lottery, const int &total_boletos, std::mt19937 &mt){
  std::uniform_int_distribution<> dist(0, total_boletos-1);
  lottery = dist(mt);
}
static void run_lottery_scheduling(vector<Process>& procs, int quantum, int last_instant){
  queue<int> ready;
  vector<int> remaining(procs.size(), 0);
  for(size_t i=0; i<procs.size(); i++){
    remaining[i] = procs[i].service_time;
  }
  //vector<int> tickets(procs.size(), 0);
  int total_tickets = 0;
  std::random_device rd;
  std::mt19937 gen(rd());
  int j = 0;
  int n = static_cast<int>(procs.size());
  while(j < n && procs[j].arrival_time == 0){
    procs[j].priority = ticketsroll(1, 100);
    total_tickets += procs[j].priority;
    j++;
  }
  int lottery;
  int q_left = quantum;
  for(int t=0; t < last_instant; t++){
    if(ready.empty() && total_tickets > 0){
      reroll(lottery, total_tickets, gen);
      int idx = 0;
      int acum = 0;
      while(static_cast<size_t>(idx) < remaining.size()){
          if(remaining[idx] > 0){
            acum += procs[idx].priority;
            if(acum > lottery){
              ready.push(idx);
              q_left = quantum;
              break;
          }
        }
        idx++;
      }
    }
    if(!ready.empty()){
      int idx = ready.front();
      remaining[idx]--;
      q_left--;
      if (remaining[idx] == 0) {
                procs[idx].finish_time = t + 1;
                procs[idx].turnaround_time = procs[idx].finish_time - procs[idx].arrival_time;
                procs[idx].waiting_time = procs[idx].turnaround_time - procs[idx].service_time;
                total_tickets -= procs[idx].priority;
                procs[idx].priority = 0;
                ready.pop();
                q_left = quantum;
            } else if (q_left == 0) {
                ready.pop();
                q_left = quantum;
            }
        }
     while (j < n && procs[j].arrival_time == t + 1) {
                procs[j].priority = ticketsroll(1,100);
                total_tickets += procs[j].priority;
                j++;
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

    run_lottery_scheduling(procs, QUANTUM, last_instant);

    cout << "Lottery Scheduling (Q=" << QUANTUM << ")\n";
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
