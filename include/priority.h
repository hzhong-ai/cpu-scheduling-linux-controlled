#ifndef PRIORITY_H
#define PRIORITY_H

#include "scheduler.h"

class PriorityScheduler : public Scheduler {
private:
    int quantum;

public:
    PriorityScheduler(int last_inst, const std::vector<Process>& procs, int q = 1);
    void execute() override;
    std::string get_name() const override;
};

#endif
