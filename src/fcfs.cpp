#include "fcfs.h"

FCFSScheduler::FCFSScheduler(int last_inst, const std::vector<Process>& procs)
    : Scheduler(last_inst, procs) {}

std::string FCFSScheduler::get_name() const {
    return "FCFS";
}

void FCFSScheduler::execute() {
    int current_time = processes[0].arrival_time;
    for (size_t i = 0; i < processes.size(); i++) {
        int arr = processes[i].arrival_time;
        int serv = processes[i].service_time;

        if (current_time < arr) {
            current_time = arr;
        }

        processes[i].finish_time = current_time + serv;
        processes[i].turnaround_time = processes[i].finish_time - arr;
        processes[i].norm_turn = (processes[i].turnaround_time * 1.0f) / serv;

        for (int j = current_time; j < processes[i].finish_time && j < last_instant; j++) {
            timeline[j][i] = '*';
        }
        for (int j = arr; j < current_time && j < last_instant; j++) {
            timeline[j][i] = '.';
        }

        current_time += serv;
    }
}
