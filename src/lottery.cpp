#include <iostream>
#include <vector>
#include <string>
#include <cstdlib>
#include <ctime>
#include <random> // Librería para generar números pseudoaleatorios
#include "process.h"

using namespace std;

#define QUANTUM 3

static void run_lottery_scheduling(vector<Process>& procs, int quantum, int last instant){
  queue<int> ready;
  vector<int> remaining(procs.size(), 0)
  for(size_t i=0; i<procs.size, i++){
    remaining[i] = procs[i].service_time;
  }
  std::random_device rd;
  std::mt19937 gen(rd());
  //std::uniform_int_distribution<> dist(0, procs.size()); - Rango del sorteo

}
