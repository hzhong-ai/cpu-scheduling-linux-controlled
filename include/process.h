#ifndef PROCESS_H
#define PROCESS_H

#include <string>
#include <sys/types.h>

struct Process {
    std::string name;
    int arrival_time;
    int service_time;
    int remaining_time;
    int priority;
    int tickets;
    int finish_time;
    int turnaround_time;
    float norm_turn;
    pid_t system_pid;
    bool is_completed;

    Process(std::string n = "", int arr = 0, int serv = 0, int prio = 0, int tix = 100);
};

#endif
