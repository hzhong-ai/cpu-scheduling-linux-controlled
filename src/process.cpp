#include "process.h"

Process::Process(std::string n, int arr, int serv, int prio, int tix)
    : name(n), arrival_time(arr), service_time(serv), remaining_time(serv),
      priority(prio), tickets(tix), finish_time(0), turnaround_time(0),
      norm_turn(0.0f), system_pid(-1), is_completed(false) {}
