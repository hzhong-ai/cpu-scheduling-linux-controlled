#include "priority.h"
#include <vector>
#include <tuple>
#include <algorithm>

static bool compare_priority(const std::tuple<int, int, int>& a, const std::tuple<int, int, int>& b) {
    if (std::get<0>(a) == std::get<0>(b))
        return std::get<2>(a) > std::get<2>(b);
    return std::get<0>(a) > std::get<0>(b);
}

PriorityScheduler::PriorityScheduler(int last_inst, const std::vector<Process>& procs, int q)
    : Scheduler(last_inst, procs), quantum(q) {}

std::string PriorityScheduler::get_name() const {
    return "Aging";
}

void PriorityScheduler::execute() {
    std::vector<std::tuple<int, int, int>> ready_list;
    int j = 0;
    int current_process = -1;
    int n = processes.size();

    for (int time = 0; time < last_instant; time++) {
        while (j < n && processes[j].arrival_time <= time) {
            ready_list.push_back(std::make_tuple(processes[j].priority, j, 0));
            j++;
        }

        for (size_t i = 0; i < ready_list.size(); i++) {
            if (std::get<1>(ready_list[i]) == current_process) {
                std::get<2>(ready_list[i]) = 0;
                std::get<0>(ready_list[i]) = processes[current_process].priority;
            } else {
                std::get<0>(ready_list[i])++;
                std::get<2>(ready_list[i])++;
            }
        }

        std::sort(ready_list.begin(), ready_list.end(), compare_priority);
        if (!ready_list.empty()) {
            current_process = std::get<1>(ready_list[0]);
            int q_left = quantum;
            while (q_left-- && time < last_instant) {
                timeline[time][current_process] = '*';
                time++;
            }
            time--;
        }
    }
    fill_in_wait_time();
}
